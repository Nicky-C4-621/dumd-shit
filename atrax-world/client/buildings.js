// The city's buildings, between and around the landmarks.
//
// With the Blender kit (blender/hmkit/buildings.py -> assets/buildings.glb and
// the baked facade textures in assets/tex/), the streets are lined with
// terraces of gothic tenements, towers and brutalist-gothic blocks facing the
// roads and squares, medium buildings fill some of the open ground, and a
// ring of tall silhouettes stands against the sky. Everything is instanced:
// one InstancedMesh per material per variant, about 30 draw calls in all.
//
// Lit windows are not modelled: the facade material reads the window mask and
// hashes (window cell, building, wall face) so most windows are dark and a few
// glow, warm sodium mostly, the odd sickly green, cyan, red or violet, a very
// few flickering. Heights vary without stretching anything: a vertex-shader
// lift raises everything above SPLIT_Y by whole storeys (UVs follow).
//
// Without the kit (?noassets, or files missing) the older box towers stand in.
import * as THREE from 'three';
import { mulberry32, canvasTexture, glyphTexture, NEON, SIGILS, placeMatrix } from './util.js';

const rand = mulberry32(202);
const pick = (a) => a[Math.floor(rand() * a.length)];

// ---------------------------------------------------------------- the kit
// Footprints (w along x, d along z, metres; front faces +z) and how each
// variant may be used; they must match blender/hmkit/buildings.py.
const SPLIT_Y = 6; // the lift raises everything above this height
const PLAIN_FLAG = 1000; // u offset marking plain-wall (and bare-iron) faces
const KIT = {
  bldg_narrow: { w: 4, d: 12, h: 18.5, lifts: [0, 0, 4, 8], street: 3, fill: 0 },
  bldg_tenement: { w: 8, d: 12, h: 26, lifts: [0, 0, 4, 8, 12], street: 5, fill: 2 },
  bldg_corner: { w: 12, d: 12, h: 28, lifts: [0, 4, 8], street: 3, fill: 2 },
  bldg_tower: { w: 12, d: 12, h: 52, lifts: [0, 4, 8], street: 1, fill: 1.2 },
  bldg_block: { w: 16, d: 12, h: 33, lifts: [0, 0, 4, 8, 12], street: 2.2, fill: 2 },
  bldg_highrise: { w: 12, d: 12, h: 62, lifts: [0, 8, 16, 24], street: 0.6, fill: 1.4 },
  bldg_ruin: { w: 12, d: 12, h: 16, lifts: [0], street: 0.5, fill: 1.4, dead: true },
  bldg_sil_spire: { w: 16, d: 16, h: 75, lifts: [0, 8, 16, 24, 32], ring: 1 },
  bldg_sil_slab: { w: 24, d: 12, h: 74, lifts: [0, 8, 16, 24, 32], ring: 1 },
  bldg_sil_crown: { w: 16, d: 16, h: 64, lifts: [0, 8, 16, 24, 32], ring: 1 },
};

// How much room the landmarks get (beyond their radius), by type.
const LANDMARK_MARGIN = { shop: 0.8, home: 1.2, well: 3, gate: 6, cathedral: 4, market: 4, pool: 5, antenna: 6, shrine: 5 };

// Window light: share of lit windows, their colours, how far they shine through fog.
const OCCUPANCY = 0.19;
const FILL_COUNT = 40; // medium buildings off the streets; the rest of the open ground stays mud
const RING_FOG = 0.8; // the far ring is fogged a little less, so it stands as a silhouette

// ---------------------------------------------------------------- shaders
const COMMON_VERT = /* glsl */ `
attribute float aLift;
uniform float uSplit;
varying vec2 vBkUv;
varying float vBkY;
flat varying float vBkFace;
flat varying vec2 vBkSeed;
`;

// Raise what is above the split by the instance's lift; keep wall UVs in metres.
function liftVertex(shader, withUv) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${COMMON_VERT}`)
    .replace(
      '#include <begin_vertex>',
      `vec3 transformed = vec3( position );
      float bkUp = step( uSplit, position.y ) * aLift;
      transformed.y += bkUp;
      vBkY = transformed.y;
      ${
        withUv
          ? `vBkUv = vec2( uv.x, 1.0 - uv.y ); // glTF stores v flipped; back to metres up the wall
      if ( abs( normal.y ) < 0.5 ) vBkUv.y += bkUp / ( uv.x > ${PLAIN_FLAG / 2}.0 ? 4.0 : 8.0 );
      vBkFace = floor( atan( normal.x, normal.z ) * 1.2732 + 4.5 );
      #ifdef USE_INSTANCING
        vBkSeed = instanceMatrix[ 3 ].xz;
      #else
        vBkSeed = vec2( 0.0 );
      #endif`
          : ''
      }`,
    );
}

const FRAG_COMMON = /* glsl */ `
varying vec2 vBkUv;
varying float vBkY;
flat varying float vBkFace;
flat varying vec2 vBkSeed;
uniform float uFogScale;
uniform float uGlowFog;
float bkHash( vec3 p3 ) {
  p3 = fract( p3 * 0.1031 );
  p3 += dot( p3, p3.zyx + 31.32 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
mat3 bkFrame( vec3 eye, vec3 n, vec2 uv ) {
  vec3 q0 = dFdx( eye ), q1 = dFdy( eye );
  vec2 st0 = dFdx( uv ), st1 = dFdy( uv );
  vec3 q1p = cross( q1, n ), q0p = cross( n, q0 );
  vec3 T = q1p * st0.x + q0p * st1.x;
  vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max( dot( T, T ), dot( B, B ) );
  float s = det == 0.0 ? 0.0 : inversesqrt( det );
  return mat3( T * s, B * s, n );
}
`;

// The scene's fog chunk, with the fog scaled and the window light let through.
function fogChunk() {
  const chunk = THREE.ShaderChunk.fog_fragment;
  const mix = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );';
  if (!chunk.includes(mix)) return chunk;
  return chunk.replace(mix, `fogFactor *= uFogScale;\n${mix}\ngl_FragColor.rgb += bkGlow * fogFactor * uGlowFog;`);
}

function facadeMaterial(tex, time, { occupancy = OCCUPANCY, fogScale = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.08 });
  m.name = 'bk_facade';
  const uniforms = {
    uSplit: { value: SPLIT_Y },
    uFacade: { value: tex.albedo },
    uFacadeN: { value: tex.normal },
    uMask: { value: tex.mask },
    uPlain: { value: tex.plainAlbedo },
    uPlainN: { value: tex.plainNormal },
    uTime: time,
    uOcc: { value: occupancy },
    uStreet: { value: 0.22 },
    uFogScale: { value: fogScale },
    uGlowFog: { value: 0.35 },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    liftVertex(shader, true);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${FRAG_COMMON}
        uniform sampler2D uFacade, uFacadeN, uMask, uPlain, uPlainN;
        uniform float uTime, uOcc, uStreet;`,
      )
      .replace(
        '#include <map_fragment>',
        `float bkPlain = step( ${PLAIN_FLAG / 2}.0, vBkUv.x );
        vec2 bkUvP = vBkUv - vec2( ${PLAIN_FLAG}.0, 0.0 );
        diffuseColor *= mix( texture2D( uFacade, vBkUv ), texture2D( uPlain, bkUvP ), bkPlain );
        float bkMask = texture2D( uMask, vBkUv ).r * ( 1.0 - bkPlain );
        vec3 bkGlow = vec3( 0.0 );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, 0.16, bkMask );`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix( metalnessFactor, 0.5, bkMask );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 bkN = mix( texture2D( uFacadeN, vBkUv ).xyz, texture2D( uPlainN, bkUvP ).xyz, bkPlain ) * 2.0 - 1.0;
        normal = normalize( bkFrame( - vViewPosition, normal, vBkUv ) * bkN );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec2 cell = floor( vBkUv * vec2( 4.0, 2.0 ) );
          vec3 key = vec3( cell + vBkSeed * 0.731, vBkFace * 3.17 + vBkSeed.x * 0.0113 );
          float hb = bkHash( vec3( vBkSeed * 0.379, 5.3 ) );         // the building's mood
          float h1 = bkHash( key );
          float h2 = bkHash( key.yzx + 17.0 );
          float h3 = bkHash( key.zxy + 41.0 );
          float occ = uOcc * ( 0.45 + 1.1 * hb ) * ( cell.y < 0.5 ? 1.6 : 1.0 );
          float lit = step( 1.0 - occ, h1 );
          vec3 col = mix( vec3( 1.0, 0.42, 0.12 ), vec3( 1.0, 0.7, 0.36 ), h3 );   // sodium to candle
          col = h2 > 0.885 ? vec3( 0.5, 1.0, 0.22 ) : col;   // bile green
          col = h2 > 0.925 ? vec3( 0.35, 0.9, 1.0 ) : col;   // cold cyan
          col = h2 > 0.955 ? vec3( 1.0, 0.12, 0.16 ) : col;  // blood red
          col = h2 > 0.98 ? vec3( 0.66, 0.36, 1.0 ) : col;   // violet
          float sy = fract( vBkUv.y * 2.0 );
          float blind = h3 > 0.55 ? smoothstep( 0.0, 0.02, ( 0.45 + h2 * 0.5 ) - sy ) : 1.0;   // a drawn blind
          float glow = ( 0.3 + 0.55 * h3 * h3 ) * ( 0.75 + 0.25 * sy );
          float flick = 1.0;
          if ( h1 > 0.995 - occ * 0.06 ) flick = 0.3 + 0.7 * smoothstep( -0.3, 0.5, sin( uTime * ( 0.6 + 2.0 * h3 ) + h2 * 40.0 ) + 0.4 * sin( uTime * 7.3 + h3 * 9.0 ) );
          bkGlow = bkMask * lit * blind * flick * glow * col;
          // light spilling onto the stone round a lit window, and the street's
          // lamps and shopfronts washing the lower walls
          float halo = texture2D( uMask, vBkUv, 4.0 ).r * ( 1.0 - bkMask ) * ( 1.0 - bkPlain );
          vec3 wall = diffuseColor.rgb;
          totalEmissiveRadiance += bkGlow + wall * ( halo * lit * flick * col * 0.9 + uStreet * vec3( 1.0, 0.55, 0.3 ) * exp( - vBkY * 0.16 ) );
        }`,
      )
      .replace('#include <fog_fragment>', fogChunk());
  };
  m.customProgramCacheKey = () => 'bk_facade';
  return m;
}

function darkMaterial(tex, { fogScale = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.5 });
  m.name = 'bk_dark';
  const uniforms = {
    uSplit: { value: SPLIT_Y },
    uSlate: { value: tex.slate },
    uSlateN: { value: tex.slateNormal },
    uFogScale: { value: fogScale },
    uGlowFog: { value: 0 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    liftVertex(shader, true);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${FRAG_COMMON}
        uniform sampler2D uSlate, uSlateN;`,
      )
      .replace(
        '#include <map_fragment>',
        `float bkBare = step( ${PLAIN_FLAG / 2}.0, vBkUv.x );
        vec3 bkSlate = texture2D( uSlate, vBkUv ).rgb * 1.6;
        diffuseColor.rgb *= mix( bkSlate, vec3( 0.028, 0.03, 0.036 ), bkBare );
        vec3 bkGlow = vec3( 0.0 );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( 0.5, 0.4, bkBare );`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix( 0.35, 0.85, bkBare );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 bkN = mix( texture2D( uSlateN, vBkUv ).xyz * 2.0 - 1.0, vec3( 0.0, 0.0, 1.0 ), bkBare );
        normal = normalize( bkFrame( - vViewPosition, normal, vBkUv ) * bkN );`,
      )
      .replace('#include <fog_fragment>', fogChunk());
  };
  m.customProgramCacheKey = () => 'bk_dark';
  return m;
}

function neonMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  m.name = 'bk_neon';
  const uniforms = { uSplit: { value: SPLIT_Y } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    liftVertex(shader, false);
  };
  m.customProgramCacheKey = () => 'bk_neon';
  return m;
}

// ---------------------------------------------------------------- the street signs
// Every sigil in every neon colour on one canvas: all signs are one draw call.
const ATLAS_COLS = 4;
const ATLAS_ROWS = 16;
const SIGN_COLOURS = [...NEON, 0xffb36b];

function signAtlas() {
  return canvasTexture(256 * ATLAS_COLS, 64 * ATLAS_ROWS, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'bold 40px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let i = 0;
    for (const c of SIGN_COLOURS) {
      for (const text of SIGILS) {
        if (i >= ATLAS_COLS * ATLAS_ROWS) break;
        const color = '#' + c.toString(16).padStart(6, '0');
        const x = (i % ATLAS_COLS) * 256 + 128;
        const y = Math.floor(i / ATLAS_COLS) * 64 + 32;
        g.shadowColor = color;
        g.shadowBlur = 12;
        g.fillStyle = color;
        g.fillText(text, x, y, 236);
        i++;
      }
    }
  });
}

function buildSigns(scene, animated, signs) {
  if (!signs.length) return;
  const tex = signAtlas();
  tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(1, 1);
  const cells = new Float32Array(signs.length * 2);
  signs.forEach((s, i) => {
    cells[i * 2] = s.cell % ATLAS_COLS;
    cells[i * 2 + 1] = Math.floor(s.cell / ATLAS_COLS);
  });
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vMapUv = vec2( ( aCell.x + uv.x ) / ${ATLAS_COLS}.0, 1.0 - ( aCell.y + 1.0 - uv.y ) / ${ATLAS_ROWS}.0 );`,
      );
  };
  mat.customProgramCacheKey = () => 'bk_signs';
  const mesh = new THREE.InstancedMesh(geo, mat, signs.length);
  mesh.name = 'bk_signs';
  mesh.frustumCulled = false;
  const white = new THREE.Color(1, 1, 1);
  signs.forEach((s, i) => {
    mesh.setMatrixAt(i, s.matrix);
    mesh.setColorAt(i, white);
  });
  scene.add(mesh);
  // half of them failing, like the old ones
  const failing = signs.map((s, i) => ({ i, phase: s.phase })).filter((s) => signs[s.i].flicker);
  const dim = new THREE.Color(0.15, 0.15, 0.15);
  animated.push((t) => {
    for (const s of failing) {
      const f = Math.sin(t * 13 + s.phase) + Math.sin(t * 3.1 + s.phase * 2);
      mesh.setColorAt(s.i, f > 1.2 ? dim : white);
    }
    if (failing.length) mesh.instanceColor.needsUpdate = true;
  });
}

// ---------------------------------------------------------------- layout
// A footprint: centre, yaw (front = local +z), half sizes.
function corners(f, pad = 0) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  const hw = f.hw + pad;
  const hd = f.hd + pad;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => [f.x + x * c + z * s, f.z - x * s + z * c]);
}

// Separating-axis test for two rotated rectangles.
function rectsOverlap(a, b, gap = 0) {
  const pa = corners(a, gap / 2);
  const pb = corners(b, gap / 2);
  for (const f of [a, b]) {
    for (const [ax, az] of [
      [Math.cos(f.yaw), -Math.sin(f.yaw)],
      [Math.sin(f.yaw), Math.cos(f.yaw)],
    ]) {
      const proj = (p) => p.map(([x, z]) => x * ax + z * az);
      const A = proj(pa);
      const B = proj(pb);
      if (Math.max(...A) < Math.min(...B) || Math.max(...B) < Math.min(...A)) return false;
    }
  }
  return true;
}

// Points over the footprint (edges and inside), to test against the ground plan.
function samples(f, step = 2) {
  const out = [];
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  const nx = Math.max(1, Math.ceil((2 * f.hw) / step));
  const nz = Math.max(1, Math.ceil((2 * f.hd) / step));
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      const x = -f.hw + (2 * f.hw * i) / nx;
      const z = -f.hd + (2 * f.hd * j) / nz;
      out.push([f.x + x * c + z * s, f.z - x * s + z * c]);
    }
  }
  return out;
}

function distToRect(px, pz, f) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  const dx = px - f.x;
  const dz = pz - f.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const ex = Math.max(Math.abs(lx) - f.hw, 0);
  const ez = Math.max(Math.abs(lz) - f.hd, 0);
  return Math.hypot(ex, ez);
}

function planner(world, layout) {
  const placed = [];
  const landmarks = world.landmarks || [];
  const curiosities = world.curiosities || [];
  const lamps = world.lamps || [];
  // where a road stops short (the Processional Way beyond the gate), keep its line open
  const roadEnds = layout.roads.flatMap((r) => [r.points[0], r.points[r.points.length - 1]].map(([x, z]) => ({ x, z, r: r.width / 2 + 5 })));
  const groundFree = (f, pad) => samples(f).every(([x, z]) => !layout.onRoad(x, z, pad) && !layout.onPaved(x, z, pad)) && roadEnds.every((e) => distToRect(e.x, e.z, f) > e.r);
  const awayFromLandmarks = (f, extra = 0) =>
    landmarks.every((l) => distToRect(l.x, l.z, f) > l.radius + (LANDMARK_MARGIN[l.type] ?? 4) + extra) &&
    curiosities.every((c) => distToRect(c.x, c.z, f) > 2.5 + extra) &&
    lamps.every((p) => distToRect(p.x, p.z, f) > 1.2);
  return {
    placed,
    groundFree,
    awayFromLandmarks,
    free(f, gap = 0) {
      return placed.every((o) => !rectsOverlap(o, f, gap));
    },
    add(f) {
      placed.push(f);
    },
  };
}

function weighted(names, key) {
  const items = names.filter((n) => KIT[n][key]);
  const total = items.reduce((s, n) => s + KIT[n][key], 0);
  return () => {
    let r = rand() * total;
    for (const n of items) if ((r -= KIT[n][key]) <= 0) return n;
    return items[items.length - 1];
  };
}

// Walk a straight frontage (a -> b, the street on the left when walking with
// `side` = -1, right with +1) placing terraced buildings that face the street.
function lineFrontage(plan, a, b, inset, side, choose, out, { minSetback = 0.4, alley = 0.22, reach = 6 } = {}) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 4) return;
  const ux = dx / len;
  const uz = dz / len;
  const nx = -uz * side; // away from the street
  const nz = ux * side;
  const yaw = Math.atan2(-nx, -nz); // front (+z) toward the street
  let t = 0;
  let misses = 0;
  while (t < len - 2) {
    const name = choose();
    const k = KIT[name];
    if (t + k.w > len + 1) {
      t += 2;
      continue;
    }
    let ok = null;
    for (let off = inset + minSetback; off <= inset + minSetback + reach; off += 0.5) {
      const f = { name, x: a[0] + ux * (t + k.w / 2) + nx * (off + k.d / 2), z: a[1] + uz * (t + k.w / 2) + nz * (off + k.d / 2), yaw, hw: k.w / 2, hd: k.d / 2 };
      if (plan.groundFree(f, 0.3)) {
        ok = f;
        break;
      }
    }
    if (ok && plan.awayFromLandmarks(ok) && plan.free(ok, 0.05)) {
      plan.add(ok);
      out.push({ ...ok, street: true });
      t += k.w + (rand() < alley ? 3 + rand() * 3 : 0);
      misses = 0;
    } else {
      t += 2;
      misses++;
    }
  }
}

function layoutCity(world, layout) {
  const plan = planner(world, layout);
  const out = [];
  const street = weighted(Object.keys(KIT), 'street');
  const roads = layout.roads;
  const paved = layout.paved;
  // 1. the frontages: roads first (the Processional Way leads), then the squares
  for (const r of roads) {
    for (let i = 0; i < r.points.length - 1; i++) {
      for (const side of [1, -1]) lineFrontage(plan, r.points[i], r.points[i + 1], r.width / 2, side, street, out);
    }
  }
  for (const p of paved) {
    if (p.shape === 'rect') {
      const x0 = p.x - p.w / 2;
      const x1 = p.x + p.w / 2;
      const z0 = p.z - p.d / 2;
      const z1 = p.z + p.d / 2;
      // walk each edge with the square on the walker's left
      const edges = [
        [[x0, z1], [x0, z0]],
        [[x0, z0], [x1, z0]],
        [[x1, z0], [x1, z1]],
        [[x1, z1], [x0, z1]],
      ];
      // a pavement beside a road fronts only along its length; a square on every side
      const long = Math.max(p.w, p.d);
      for (const [a, b] of edges) {
        if (p.kind === 'pavement' && Math.hypot(b[0] - a[0], b[1] - a[1]) < long) continue;
        lineFrontage(plan, a, b, 0, -1, street, out, { reach: 2 });
      }
    } else {
      const R = p.shape === 'ring' ? p.r1 : p.r;
      if (R < 10) continue;
      const n = Math.max(6, Math.round((Math.PI * 2 * R) / 10));
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        lineFrontage(plan, [p.x + Math.cos(a0) * R, p.z + Math.sin(a0) * R], [p.x + Math.cos(a1) * R, p.z + Math.sin(a1) * R], 0, -1, street, out, { alley: 0.5, reach: 2 });
      }
    }
  }
  // 2. fill: medium buildings on some of the open ground, leaving fields of mud
  const fill = weighted(Object.keys(KIT), 'fill');
  const mud = (x, z) => Math.sin(x * 0.043 + 1.3) * Math.sin(z * 0.051 - 0.7) + 0.55 * Math.sin((x - z) * 0.07 + 2.1);
  let fills = 0;
  for (let i = 0; i < 9000 && fills < FILL_COUNT; i++) {
    const x = (rand() - 0.5) * 196;
    const z = (rand() - 0.5) * 196;
    if (Math.hypot(x, z) > 94 || mud(x, z) < -0.75) continue;
    const name = fill();
    const k = KIT[name];
    // turned to face the nearest road, roughly
    let best = Infinity;
    let yaw = Math.floor(rand() * 4) * (Math.PI / 2);
    for (const r of roads) {
      for (let j = 0; j < r.points.length - 1; j++) {
        const [ax, az] = r.points[j];
        const [bx, bz] = r.points[j + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        const px = ax + t * dx - x;
        const pz = az + t * dz - z;
        const d = Math.hypot(px, pz);
        if (d < best && d < 40) {
          best = d;
          yaw = Math.round(Math.atan2(px, pz) / (Math.PI / 2)) * (Math.PI / 2);
        }
      }
    }
    const f = { name, x, z, yaw: yaw + (rand() - 0.5) * 0.1, hw: k.w / 2, hd: k.d / 2 };
    if (!plan.free(f, 2.5) || !plan.awayFromLandmarks(f, 2) || !plan.groundFree(f, 1.5)) continue;
    plan.add(f);
    out.push(f);
    fills++;
  }
  // 3. the outer ring of towers against the sky
  // (ring towers may crowd each other: they are only seen as one wall)
  const ring = weighted(Object.keys(KIT), 'ring');
  const ringed = [];
  for (const [n, R0, R1] of [
    [38, 100, 108],
    [30, 114, 126],
  ]) {
    for (let i = 0; i < n; i++) {
      const a = ((i + (R0 > 110 ? 0.5 : 0) + (rand() - 0.5) * 0.5) / n) * Math.PI * 2;
      const R = R0 + rand() * (R1 - R0);
      const name = ring();
      const k = KIT[name];
      const x = Math.cos(a) * R;
      const z = Math.sin(a) * R;
      const f = { name, x, z, yaw: Math.atan2(-x, -z) + (rand() - 0.5) * 0.6, hw: k.w / 2, hd: k.d / 2, ring: true };
      if (!plan.free(f, 2) || !plan.awayFromLandmarks(f, 2) || ringed.some((o) => Math.hypot(o.x - x, o.z - z) < 11)) continue;
      ringed.push(f);
      out.push(f);
    }
  }
  return out;
}

// The ground plan of the kit city, without drawing it (for tools and tests).
export function planCity(world, layout) {
  return layoutCity(world, layout).map(({ name, x, z, yaw, hw, hd, street = false, ring = false }) => ({ name, x, z, yaw, w: hw * 2, d: hd * 2, street, ring }));
}

// ---------------------------------------------------------------- the kit city
function kitTextures(lib) {
  const t = (n) => lib.texture(n);
  const tex = {
    gothic: { albedo: t('facade_gothic_albedo'), normal: t('facade_gothic_normal'), mask: t('facade_gothic_mask'), plainAlbedo: t('facade_gothic_plain_albedo'), plainNormal: t('facade_gothic_plain_normal') },
    concrete: { albedo: t('facade_concrete_albedo'), normal: t('facade_concrete_normal'), mask: t('facade_concrete_mask'), plainAlbedo: t('facade_concrete_plain_albedo'), plainNormal: t('facade_concrete_plain_normal') },
    slate: t('roof_slate_albedo'),
    slateNormal: t('roof_slate_normal'),
  };
  const all = [...Object.values(tex.gothic), ...Object.values(tex.concrete), tex.slate, tex.slateNormal];
  return all.every(Boolean) ? tex : null;
}

function buildKitCity(scene, world, ctx) {
  const { lib, layout, colliders, animated } = ctx;
  const tex = kitTextures(lib);
  if (!tex) return false;
  const time = { value: 0 };
  animated.push((t) => {
    time.value = t;
  });
  const mats = {};
  const material = (kind, ring, dead) => {
    const key = `${kind}${ring ? '_ring' : ''}${dead ? '_dead' : ''}`;
    if (!mats[key]) {
      const fogScale = ring ? RING_FOG : 1;
      if (kind === 'bk_facade_gothic') mats[key] = facadeMaterial(tex.gothic, time, { occupancy: dead ? 0 : ring ? OCCUPANCY * 1.2 : OCCUPANCY, fogScale });
      else if (kind === 'bk_facade_concrete') mats[key] = facadeMaterial(tex.concrete, time, { occupancy: dead ? 0 : ring ? OCCUPANCY * 1.2 : OCCUPANCY, fogScale });
      else if (kind === 'glow_bk_neon') mats[key] = neonMaterial();
      else mats[key] = darkMaterial(tex, { fogScale });
    }
    return mats[key];
  };

  const plan = layoutCity(world, layout);
  const signs = [];
  const byName = new Map();
  for (const f of plan) {
    const k = KIT[f.name];
    f.lift = pick(k.lifts);
    f.neon = k.ring ? rand() < 0.7 : rand() < 0.45;
    f.color = new THREE.Color(pick(NEON)).multiplyScalar(f.ring ? 2.2 : 1.6);
    if (!byName.has(f.name)) byName.set(f.name, []);
    byName.get(f.name).push(f);
    // the camera keeps out, the clutter keeps off
    const short = Math.min(k.w, k.d);
    const long = Math.max(k.w, k.d);
    const along = k.w >= k.d ? [Math.cos(f.yaw), -Math.sin(f.yaw)] : [Math.sin(f.yaw), Math.cos(f.yaw)];
    const n = Math.max(1, Math.ceil(long / short));
    for (let i = 0; i < n; i++) {
      const o = n === 1 ? 0 : -(long - short) / 2 + ((long - short) * i) / (n - 1);
      const cx = f.x + along[0] * o;
      const cz = f.z + along[1] * o;
      if (!f.ring) colliders.push({ x: cx, z: cz, r: (f.street ? 0.55 : 0.62) * short });
      layout.claim(cx, cz, short * 0.58);
    }
    if (f.street && !k.dead) addSigns(f, k, signs);
  }

  let instances = 0;
  let calls = 1; // the signs
  let triangles = 0;
  for (const [name, list] of byName) {
    const root = lib.roots.get(name);
    if (!root) continue;
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const kind = o.material.name;
      const dead = KIT[name].dead;
      const ring = !!KIT[name].ring;
      const users = kind === 'glow_bk_neon' ? list.filter((f) => f.neon) : list;
      if (!users.length) return;
      const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld));
      geo.setAttribute('aLift', new THREE.InstancedBufferAttribute(new Float32Array(users.map((f) => f.lift)), 1));
      const im = new THREE.InstancedMesh(geo, material(kind, ring, dead), users.length);
      im.name = `${name}:${kind}`;
      im.frustumCulled = false;
      users.forEach((f, i) => {
        im.setMatrixAt(i, placeMatrix(f.x, 0, f.z, f.yaw, 1));
        if (kind === 'glow_bk_neon') im.setColorAt(i, f.color);
      });
      scene.add(im);
      calls++;
      triangles += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * users.length;
    });
    instances += list.length;
  }
  buildSigns(scene, animated, signs);
  console.info(`[buildings] ${instances} buildings (${plan.filter((f) => f.street).length} on the streets, ${plan.filter((f) => f.ring).length} in the far ring), ${signs.length} signs, ${calls} draw calls, ${Math.round(triangles / 1000)}k triangles`);
  return true;
}

// Neon on the street fronts: a sign over the ground floor, now and then a blade
// sign hung off the corner, some of them failing.
function addSigns(f, k, signs) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  const at = (lx, ly, lz) => new THREE.Vector3(f.x + lx * c + lz * s, ly + (ly > SPLIT_Y ? f.lift : 0), f.z - lx * s + lz * c);
  const colour = Math.floor(rand() * SIGN_COLOURS.length);
  const cell = () => colour * SIGILS.length + Math.floor(rand() * SIGILS.length);
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  if (rand() < 0.5) {
    const w = Math.min(5, k.w - 1.2);
    const y = f.name === 'bldg_tenement' ? 3.75 : 4.55;
    const z = k.d / 2 + (f.name === 'bldg_tenement' ? 0.34 : 0.26);
    q.setFromAxisAngle(up, f.yaw);
    signs.push({ cell: cell(), matrix: new THREE.Matrix4().compose(at((rand() - 0.5) * (k.w - 1.2 - w), y, z), q, new THREE.Vector3(w, w / 4, 1)), flicker: rand() < 0.5, phase: rand() * 10 });
  }
  if (rand() < 0.3) {
    const side = rand() < 0.5 ? -1 : 1;
    const h = 3.6 + rand() * 2.4;
    const y = 6.5 + h / 2 + rand() * 3;
    const blade = new THREE.Quaternion().setFromAxisAngle(up, f.yaw + Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2));
    signs.push({ cell: cell(), matrix: new THREE.Matrix4().compose(at(side * (k.w / 2 - 0.4), y, k.d / 2 + 0.75), blade, new THREE.Vector3(h, h / 4, 1)), flicker: rand() < 0.4, phase: rand() * 10 });
  }
}

// ---------------------------------------------------------------- the old box towers (no kit)
function windowsTexture() {
  return canvasTexture(64, 128, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    for (let y = 4; y < h - 4; y += 8) {
      for (let x = 4; x < w - 4; x += 8) {
        const r = rand();
        if (r < 0.16) {
          g.fillStyle = `rgba(255,255,255,${0.35 + rand() * 0.65})`;
          g.fillRect(x, y, 4, 5);
        } else if (r < 0.2) {
          g.fillStyle = 'rgba(255,255,255,0.12)';
          g.fillRect(x, y, 4, 5);
        }
      }
    }
  });
}

function buildBoxTowers(scene, world, ctx) {
  const { lib, layout, colliders, animated } = ctx;
  const keepClear = (x, z, pad) => layout.isClear(x, z, pad);
  const tints = NEON;
  const winTex = windowsTexture();
  const towers = tints.map(
    (tint) =>
      new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0x0d0e14, roughness: 0.75, metalness: 0.35, emissive: tint, emissiveMap: winTex, emissiveIntensity: 0.9 }),
        90,
      ),
  );
  // Roof crowns: the Blender parapet-and-spire, instanced, or a plain cone.
  const crown = lib?.mesh('tower_crown');
  const spireMesh = crown
    ? new THREE.InstancedMesh(crown.geometry.clone().applyMatrix4(crown.matrix), crown.material, 200)
    : new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 4), new THREE.MeshStandardMaterial({ color: 0x08090d, roughness: 0.6, metalness: 0.5 }), 200);
  const counts = tints.map(() => 0);
  let spires = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const placeTower = (x, z, w, d, h) => {
    const k = Math.floor(rand() * tints.length);
    if (counts[k] >= 90) return;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rand() - 0.5) * 0.3);
    m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, d));
    towers[k].setMatrixAt(counts[k]++, m);
    colliders.push({ x, z, r: Math.max(w, d) * 0.62 });
    layout.claim(x, z, Math.max(w, d) * 0.62 + 4);
    if (rand() < 0.45 && spires < 200) {
      const sh = 4 + rand() * 10;
      if (crown) m.compose(new THREE.Vector3(x, h, z), q, new THREE.Vector3(w, Math.min(w, d) * (0.5 + sh / 14), d));
      else m.compose(new THREE.Vector3(x, h + sh / 2, z), q.identity(), new THREE.Vector3(w * 0.45, sh, d * 0.45));
      spireMesh.setMatrixAt(spires++, m);
    }
    // A neon sign on some towers, half of them failing.
    if (rand() < 0.35) {
      const color = '#' + tints[k].toString(16).padStart(6, '0');
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 1.25),
        new THREE.MeshBasicMaterial({ map: glyphTexture(color, pick(SIGILS)), transparent: true, side: THREE.DoubleSide, toneMapped: false }),
      );
      const face = Math.floor(rand() * 4);
      const ang = (face * Math.PI) / 2;
      sign.position.set(x + Math.sin(ang) * (d / 2 + 0.05), 5 + rand() * Math.min(h - 6, 18), z + Math.cos(ang) * (w / 2 + 0.05));
      sign.rotation.y = ang;
      scene.add(sign);
      if (rand() < 0.5) {
        const phase = rand() * 10;
        animated.push((t) => {
          const f = Math.sin(t * 13 + phase) + Math.sin(t * 3.1 + phase * 2);
          sign.material.opacity = f > 1.2 ? 0.15 : 1;
        });
      }
    }
  };
  // Outer wall of tall towers, then a scatter inside.
  for (let i = 0; i < 400 && colliders.length < 160; i++) {
    const edge = rand() < 0.5;
    let x;
    let z;
    if (edge) {
      const side = Math.floor(rand() * 4);
      const a = (rand() - 0.5) * 250;
      const b = 98 + rand() * 25;
      [x, z] = side === 0 ? [a, -b] : side === 1 ? [a, b] : side === 2 ? [-b, a] : [b, a];
    } else {
      x = (rand() - 0.5) * 190;
      z = (rand() - 0.5) * 190;
    }
    const w = 5 + rand() * 9;
    const d = 5 + rand() * 9;
    if (!keepClear(x, z, 7)) continue;
    const h = edge ? 30 + rand() * 50 : 10 + rand() * 26;
    placeTower(x, z, w, d, h);
  }
  towers.forEach((t, i) => {
    t.count = counts[i];
    t.instanceMatrix.needsUpdate = true;
    scene.add(t);
  });
  spireMesh.count = spires;
  scene.add(spireMesh);
}

// ctx: { lib (AssetLibrary or null), layout, colliders, animated, lights }
export function buildBuildings(scene, world, ctx) {
  const haveKit = ctx.lib && Object.keys(KIT).every((n) => ctx.lib.has(n));
  if (haveKit && buildKitCity(scene, world, ctx)) return;
  buildBoxTowers(scene, world, ctx);
}
