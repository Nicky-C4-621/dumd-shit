// The ground Hollowmere stands on: content/world.json "ground" (see layout.js)
// says where the roads and paved places are; this module lays them.
//
//   mud         one big plane under everything (rising into embankments
//               outside the world's bounds, where the fog hides the edge)
//   roads       cobbled ribbons along the road polylines, one draw call
//   paved       flagstone rects, circles and rings, one draw call
//   kerbs       granite kerbstones along road and paving edges (instanced),
//               with iron drains in the gutters and a few glowing manholes
//   puddles     standing water in the roads, squares and mud (instanced)
//
// The textures are baked in Blender (blender/hmkit/ground.py): <set>_albedo,
// _normal and _orm (R occlusion, G roughness, B metalness) for cobble,
// flagstone and mud, plus "macro", a slow dirt (R) and wetness (G) map laid
// over all three in world space so nothing visibly tiles and wet patches catch
// the neon. Without them (?noassets, or a failed load) the old plain ground is
// laid instead.
//
// A paved area with "kind": "pavement" runs alongside a road and keeps the
// road's kerbs; any other paved area is a square, and a road that runs into
// it loses its kerbs there.
import * as THREE from 'three';
import { mulberry32, canvasTexture, instanceAsset } from './util.js';
import { distToSegment } from './layout.js';

const rand = mulberry32(101);

// Metres one texture tile covers (blender/hmkit/ground.py TILE).
export const GROUND_TILES = { cobble: 2.4, flagstone: 3.6, mud: 5.0, macro: 72.0 };
const Y_PAVED = 0.02;
const Y_ROAD = 0.03;
const KERB_W = 0.3; // the kerb model is 0.3 m deep, centred on its origin
const FLAT = 138; // the ground is flat out to here (the world's bounds are +-130)
const SIZE = 230; // and ends here, in fog, behind the embankment

// The moonlight is brighter than the moon in the sky (so the city can be seen
// at all), and its glint in wet stone washed the streets white wherever you
// faced the moon. Keep its diffuse light but only a quarter of its glint; the
// lamps and the neon keep theirs, rolled off softly so they smear, not blind.
const MOON_GLINT = 0.25;
function softenGlints(fragmentShader, indirectBoost) {
  const begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',
    'vec3 hmSpec0 = reflectedLight.directSpecular;\n#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',
  );
  const moon = begin === THREE.ShaderChunk.lights_fragment_begin
    ? '#include <lights_fragment_begin>' // a three.js that changed the chunk: leave the moon be
    : `${begin}
	reflectedLight.directSpecular = hmSpec0 + ( reflectedLight.directSpecular - hmSpec0 ) * ${MOON_GLINT.toFixed(2)};`;
  return fragmentShader
    .replace('#include <lights_fragment_begin>', moon)
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
	reflectedLight.indirectSpecular *= ${indirectBoost};
	reflectedLight.indirectSpecular /= 1.0 + reflectedLight.indirectSpecular;
	reflectedLight.directSpecular /= 1.0 + reflectedLight.directSpecular * 0.5;`,
    );
}

// Height of the ground. 0 everywhere anyone can walk; outside the bounds it
// rises into banks of mud and rubble that hide the world's edge.
export function groundHeight(x, z) {
  const d = Math.max(Math.abs(x), Math.abs(z));
  if (d <= FLAT) return 0;
  const t = Math.min(1, (d - FLAT) / 70);
  const n = Math.sin(x * 0.071 + 1.3) * Math.cos(z * 0.063) + 0.5 * Math.sin(x * 0.17 + z * 0.11);
  return t * t * (3 - 2 * t) * (14 + 5 * n);
}

// ctx: { lib (AssetLibrary or null), layout, colliders, animated, lights }
export function buildGround(scene, world, ctx) {
  const lib = ctx.lib;
  const tex = (name) => lib?.texture(name) ?? null;
  const set = (name) => {
    const albedo = tex(`${name}_albedo`);
    const normal = tex(`${name}_normal`);
    const orm = tex(`${name}_orm`);
    return albedo && normal && orm ? { albedo, normal, orm } : null;
  };
  const sets = { mud: set('mud'), cobble: set('cobble'), flagstone: set('flagstone') };
  const macro = tex('macro');
  if (!sets.mud || !sets.cobble || !sets.flagstone || !macro) {
    buildPlainGround(scene);
    return;
  }

  const shared = {
    hmMacro: { value: macro },
    hmMacroScale: { value: GROUND_TILES.macro },
  };
  const mud = groundMaterial(sets.mud, shared, { wetness: 1.0, dirt: new THREE.Color(0.55, 0.5, 0.45) });
  const cobble = groundMaterial(sets.cobble, shared, { wetness: 1.0, dirt: new THREE.Color(0.5, 0.46, 0.42), offset: -2 });
  const flag = groundMaterial(sets.flagstone, shared, { wetness: 0.85, dirt: new THREE.Color(0.52, 0.48, 0.44), offset: -1 });

  const add = (geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.matrixAutoUpdate = false;
    scene.add(tagGround(m));
    return m;
  };
  add(baseGeometry(), mud, 'ground_mud');
  const roads = world.ground?.roads || [];
  const paved = world.ground?.paved || [];
  if (roads.length) add(roadGeometry(roads), cobble, 'ground_roads');
  if (paved.length) add(pavedGeometry(paved), flag, 'ground_paved');

  const edges = new Edges(world, roads, paved);
  const counts = layKerbs(scene, lib, edges);
  counts.puddles = layPuddles(scene, world, edges);
  const cost = groundCost(scene);
  console.info(`[ground] ${counts.kerbs} kerbs, ${counts.drains} drains, ${counts.manholes} manholes, ${counts.puddles} puddles: ${cost.calls} draw calls, ${cost.triangles} triangles`);
}

// Draw calls and triangles of everything this module added (named ground_*, or instanced ground models).
function groundCost(scene) {
  let calls = 0;
  let triangles = 0;
  scene.traverse((o) => {
    if (!o.isMesh || !o.userData.hmGround) return;
    const g = o.geometry;
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const n = o.isInstancedMesh ? o.count : 1;
    const groups = Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
    calls += groups;
    triangles += tris * n;
  });
  return { calls, triangles: Math.round(triangles) };
}

function tagGround(obj) {
  obj.traverse((o) => (o.userData.hmGround = true));
  return obj;
}

// ---------------------------------------------------------------- materials

// A MeshStandardMaterial over one baked set, with the macro map laid on in
// world space: darker dirt, and wet patches that go glossy (and, where the
// surface is low, fill with standing water that mirrors the neon).
function groundMaterial(maps, shared, { wetness = 1, dirt, offset = 0 }) {
  const mat = new THREE.MeshStandardMaterial({
    map: maps.albedo,
    normalMap: maps.normal,
    aoMap: maps.orm,
    roughnessMap: maps.orm, // G; B (metalness) is 0 throughout, so it is not sampled
    roughness: 1,
    metalness: 0,
  });
  if (offset) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = offset * 0.5;
    mat.polygonOffsetUnits = offset;
  }
  const uniforms = {
    ...shared,
    hmWetness: { value: wetness },
    hmDirtTint: { value: dirt },
    hmWetSpec: { value: 2.5 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHmXZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n\tvHmXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D hmMacro;
uniform float hmMacroScale;
uniform float hmWetness;
uniform float hmWetSpec;
uniform vec3 hmDirtTint;
varying vec2 vHmXZ;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
	vec2 hmUv = vHmXZ / hmMacroScale;
	vec3 hmA = texture2D( hmMacro, hmUv ).rgb;
	vec3 hmB = texture2D( hmMacro, hmUv * 4.3 + vec2( 0.31, 0.67 ) ).rgb;
	float hmDirt = clamp( hmA.r * 0.8 + hmB.r * 0.4 - 0.2, 0.0, 1.0 );
	float hmWet = clamp( hmA.g * 0.8 + hmB.g * 0.45 - 0.2, 0.0, 1.0 ) * hmWetness;
	diffuseColor.rgb *= mix( vec3( 1.0 ), hmDirtTint, hmDirt );
	diffuseColor.rgb *= 1.0 - 0.35 * hmWet;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
	// water gathers in the low places first: the joints and hollows, where the occlusion is
	float hmLow = 1.0 - texture2D( aoMap, vAoMapUv ).r;
	float hmPool = smoothstep( 0.75, 1.0, hmWet + hmLow * 1.5 ) * step( 0.35, hmWet );
	roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.35 + 0.05, hmWet );
	roughnessFactor = mix( roughnessFactor, 0.06, hmPool );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
	normal = normalize( mix( normal, nonPerturbedNormal, hmPool * 0.85 ) );`,
      )
      ;
    shader.fragmentShader = softenGlints(shader.fragmentShader, '( 1.0 + hmWetSpec * max( hmWet, hmPool ) )');
  };
  mat.customProgramCacheKey = () => 'hm-ground';
  return mat;
}

// ---------------------------------------------------------------- geometry

// A mesh from flat arrays; triangles are turned to face up.
function meshGeometry(pos, uv, idx) {
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const ux = pos[b] - pos[a];
    const uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a];
    const vz = pos[c + 2] - pos[a + 2];
    if (uz * vx - ux * vz < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; // normal.y < 0
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// The mud: a big flat middle (one cell) and a ring of cells that climb into the embankment.
function baseGeometry() {
  const lines = [];
  for (let c = -SIZE; c < -FLAT - 1; c += 7) lines.push(c);
  lines.push(-FLAT, FLAT);
  for (let c = FLAT + 7; c <= SIZE + 0.1; c += 7) lines.push(Math.min(c, SIZE));
  const n = lines.length;
  const pos = [];
  const uv = [];
  const idx = [];
  const T = GROUND_TILES.mud;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = lines[i];
      const z = lines[j];
      pos.push(x, groundHeight(x, z), z);
      uv.push(x / T, -z / T);
    }
  }
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n);
    }
  }
  return meshGeometry(pos, uv, idx);
}

// Cobbled ribbons. The setts run across the road, in courses along it.
function roadGeometry(roads) {
  const pos = [];
  const uv = [];
  const idx = [];
  const T = GROUND_TILES.cobble;
  roads.forEach((r, ri) => {
    const pts = r.points;
    const hw = r.width / 2;
    const base = pos.length / 3;
    let s = ri * 7.3; // each road starts somewhere else in the texture
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const here = pts[i];
      // the direction here, and a mitre at a bend so the ribbon keeps its width
      const unit = (fx, fz, tx, tz) => {
        const l = Math.hypot(tx - fx, tz - fz) || 1;
        return [(tx - fx) / l, (tz - fz) / l];
      };
      const [ix, iz] = unit(prev[0], prev[1], here[0], here[1]);
      const [ox, oz] = unit(here[0], here[1], next[0], next[1]);
      const [dx, dz] = i === 0 ? [ox, oz] : i === pts.length - 1 ? [ix, iz] : unit(0, 0, ix + ox, iz + oz);
      const miter = i === 0 || i === pts.length - 1 ? 1 : 1 / Math.max(0.5, dx * ix + dz * iz);
      if (i > 0) s += Math.hypot(here[0] - pts[i - 1][0], here[1] - pts[i - 1][1]);
      const nx = -dz * hw * miter;
      const nz = dx * hw * miter;
      pos.push(here[0] + nx, Y_ROAD, here[1] + nz, here[0] - nx, Y_ROAD, here[1] - nz);
      uv.push(hw / T + ri * 0.37, s / T, -hw / T + ri * 0.37, s / T);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  });
  return meshGeometry(pos, uv, idx);
}

// Flagstones, aligned to the world, so where two paved places overlap they match.
function pavedGeometry(paved) {
  const pos = [];
  const uv = [];
  const idx = [];
  const T = GROUND_TILES.flagstone;
  const vert = (x, z) => {
    pos.push(x, Y_PAVED, z);
    uv.push(x / T, -z / T);
    return pos.length / 3 - 1;
  };
  for (const p of paved) {
    if (p.shape === 'rect') {
      const a = vert(p.x - p.w / 2, p.z - p.d / 2);
      const b = vert(p.x + p.w / 2, p.z - p.d / 2);
      const c = vert(p.x + p.w / 2, p.z + p.d / 2);
      const d = vert(p.x - p.w / 2, p.z + p.d / 2);
      idx.push(a, b, c, a, c, d);
    } else if (p.shape === 'circle') {
      const n = Math.max(24, Math.round(p.r * 4));
      const c = vert(p.x, p.z);
      const first = pos.length / 3;
      for (let i = 0; i < n; i++) vert(p.x + Math.cos((i / n) * Math.PI * 2) * p.r, p.z + Math.sin((i / n) * Math.PI * 2) * p.r);
      for (let i = 0; i < n; i++) idx.push(c, first + i, first + ((i + 1) % n));
    } else if (p.shape === 'ring') {
      const n = Math.max(32, Math.round(p.r1 * 3));
      const first = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        vert(p.x + Math.cos(a) * p.r0, p.z + Math.sin(a) * p.r0);
        vert(p.x + Math.cos(a) * p.r1, p.z + Math.sin(a) * p.r1);
      }
      for (let i = 0; i < n; i++) {
        const a = first + i * 2;
        const b = first + ((i + 1) % n) * 2;
        idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }
  return meshGeometry(pos, uv, idx);
}

// ---------------------------------------------------------------- what is where

// Point tests over the ground plan, for laying kerbs and puddles.
class Edges {
  constructor(world, roads, paved) {
    this.world = world;
    this.roads = roads;
    this.paved = paved;
  }

  // Distance into the nearest road surface (> 0 inside), and that road.
  roadDepth(x, z) {
    let best = -Infinity;
    let road = null;
    for (const r of this.roads) {
      for (let i = 0; i < r.points.length - 1; i++) {
        const [ax, az] = r.points[i];
        const [bx, bz] = r.points[i + 1];
        const d = r.width / 2 - distToSegment(x, z, ax, az, bx, bz);
        if (d > best) {
          best = d;
          road = r;
        }
      }
    }
    return { depth: best, road };
  }

  // Distance into a paved area (> 0 inside, < 0 outside).
  pavedDepth(p, x, z) {
    if (p.shape === 'rect') {
      const dx = p.w / 2 - Math.abs(x - p.x);
      const dz = p.d / 2 - Math.abs(z - p.z);
      return dx < 0 && dz < 0 ? -Math.hypot(dx, dz) : Math.min(dx, dz);
    }
    const d = Math.hypot(x - p.x, z - p.z);
    if (p.shape === 'circle') return p.r - d;
    return Math.min(d - p.r0, p.r1 - d); // ring
  }

  // The deepest a point lies inside any paved area (optionally of one kind, or except one).
  inPaved(x, z, { except = null, squaresOnly = false } = {}) {
    let best = -Infinity;
    for (const p of this.paved) {
      if (p === except || (squaresOnly && p.kind === 'pavement')) continue;
      best = Math.max(best, this.pavedDepth(p, x, z));
    }
    return best;
  }

  inLandmark(x, z, pad = 0) {
    for (const l of this.world.landmarks || []) if (Math.hypot(x - l.x, z - l.z) < l.radius + pad) return true;
    return false;
  }
}

// ---------------------------------------------------------------- kerbs, drains, manholes

function layKerbs(scene, lib, edges) {
  const kerbs = []; // { x, z, yaw, len }
  const drains = [];
  const manholes = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();

  // Kerbs along one straight edge from (ax, az) to (bx, bz); `out` is the unit
  // normal pointing away from the surface being kerbed, `blocked(x, z)` says
  // a piece may not go there.
  const edge = (ax, az, bx, bz, outx, outz, inset, blocked, gutter = null) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 1.0));
    const step = len / n;
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    const yaw = Math.atan2(-outx, -outz); // the kerb's +z (its road face) points back at the surface
    let sinceDrain = 4 + rand() * 6;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * step;
      const x = ax + ux * s + outx * inset;
      const z = az + uz * s + outz * inset;
      const ends = [
        [x - ux * step * 0.35, z - uz * step * 0.35],
        [x + ux * step * 0.35, z + uz * step * 0.35],
      ];
      if (blocked(x, z) || ends.some(([px, pz]) => blocked(px, pz))) {
        sinceDrain = Math.min(sinceDrain, 3);
        continue;
      }
      kerbs.push({ x, z, yaw, len: step });
      sinceDrain += step;
      if (gutter && sinceDrain > 10 + rand() * 4) {
        sinceDrain = 0;
        drains.push({ x: x - outx * (KERB_W / 2 + 0.22), z: z - outz * (KERB_W / 2 + 0.22), yaw });
      }
    }
  };

  // Road edges: the kerb stands just outside the cobbles.
  for (const r of edges.roads) {
    const hw = r.width / 2;
    const blocked = (x, z) =>
      edges.roadDepth(x, z).depth > -0.02 || edges.inPaved(x, z, { squaresOnly: true }) > 0.3 || edges.inLandmark(x, z);
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (const side of [1, -1]) {
        const ox = nx * side;
        const oz = nz * side;
        edge(ax + ox * hw, az + oz * hw, bx + ox * hw, bz + oz * hw, ox, oz, KERB_W / 2, blocked, true);
      }
    }
    // a manhole now and then, in the crown of the road
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      for (let s = 9 + rand() * 10; s < len - 4; s += 26 + rand() * 14) {
        const x = ax + ((bx - ax) * s) / len + (rand() - 0.5) * hw * 0.4;
        const z = az + ((bz - az) * s) / len + (rand() - 0.5) * hw * 0.4;
        if (edges.inLandmark(x, z, 1) || nearCuriosity(edges.world, x, z, 5)) continue;
        manholes.push({ x, z, yaw: rand() * Math.PI });
      }
    }
  }

  // Paving edges: the kerb lies just inside the flagstones' border.
  for (const p of edges.paved) {
    const blocked = (x, z) => edges.roadDepth(x, z).depth > -0.15 || edges.inPaved(x, z, { except: p }) > -0.05 || edges.inLandmark(x, z);
    if (p.shape === 'rect') {
      const x0 = p.x - p.w / 2;
      const x1 = p.x + p.w / 2;
      const z0 = p.z - p.d / 2;
      const z1 = p.z + p.d / 2;
      edge(x0, z1, x1, z1, 0, 1, -KERB_W / 2, blocked);
      edge(x1, z0, x0, z0, 0, -1, -KERB_W / 2, blocked);
      edge(x0, z0, x0, z1, -1, 0, -KERB_W / 2, blocked);
      edge(x1, z1, x1, z0, 1, 0, -KERB_W / 2, blocked);
    } else {
      const radii = p.shape === 'circle' ? [[p.r, 1]] : [[p.r1, 1], [p.r0, -1]];
      for (const [r, dir] of radii) {
        const n = Math.max(12, Math.round((Math.PI * 2 * r) / 1.0));
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2;
          const a1 = ((i + 1) / n) * Math.PI * 2;
          const am = (a0 + a1) / 2;
          edge(p.x + Math.cos(a0) * r, p.z + Math.sin(a0) * r, p.x + Math.cos(a1) * r, p.z + Math.sin(a1) * r, Math.cos(am) * dir, Math.sin(am) * dir, -KERB_W / 2, blocked);
        }
      }
    }
  }

  // Squares get a manhole or two of their own.
  for (const p of edges.paved) {
    if (p.kind === 'pavement' || p.shape === 'ring') continue;
    const tries = p.shape === 'rect' ? Math.round((p.w * p.d) / 500) : 0;
    for (let t = 0; t < tries * 6 && tries > 0; t++) {
      const x = p.x + (rand() - 0.5) * (p.w - 4);
      const z = p.z + (rand() - 0.5) * (p.d - 4);
      if (edges.roadDepth(x, z).depth > -1 || edges.inLandmark(x, z, 1) || nearCuriosity(edges.world, x, z, 5)) continue;
      if (manholes.some((m) => Math.hypot(m.x - x, m.z - z) < 12)) continue;
      manholes.push({ x, z, yaw: rand() * Math.PI });
      if (manholes.filter((m) => edges.pavedDepth(p, m.x, m.z) > 0).length >= tries) break;
    }
  }

  const mats = (list, yJitter, tilt) =>
    list.map((k) => {
      e.set((rand() - 0.5) * tilt, k.yaw + (rand() - 0.5) * 0.02, (rand() - 0.5) * tilt, 'YXZ');
      q.setFromEuler(e);
      const sx = k.len ? (k.len - 0.012) / 1.0 : 1;
      return new THREE.Matrix4().compose(new THREE.Vector3(k.x, (rand() - 0.5) * yJitter, k.z), q, new THREE.Vector3(sx, 1, 1));
    });

  const kerbGroup = instanceAsset(lib, 'kerb', mats(kerbs, 0.012, 0.025));
  if (kerbGroup) {
    const c = new THREE.Color();
    kerbGroup.traverse((o) => {
      if (!o.isInstancedMesh) return;
      for (let i = 0; i < o.count; i++) {
        const v = 0.7 + rand() * 0.55;
        const warm = rand() < 0.15 ? 0.12 : 0;
        o.setColorAt(i, c.setRGB(v * (1 + warm), v, v * (1 - warm * 0.5)));
      }
      o.instanceColor.needsUpdate = true;
    });
    scene.add(tagGround(kerbGroup));
  }
  const drainGroup = instanceAsset(lib, 'drain', mats(drains, 0, 0));
  if (drainGroup) scene.add(tagGround(drainGroup));
  const holeGroup = instanceAsset(lib, 'manhole', mats(manholes, 0, 0));
  if (holeGroup) {
    // what glows down there differs from hole to hole: mostly bile green, some cold cyan, one red
    const tints = [new THREE.Color(0.5, 1.6, 0.25), new THREE.Color(0.35, 1.4, 1.5), new THREE.Color(0.5, 1.6, 0.25), new THREE.Color(1.6, 0.2, 0.3)];
    holeGroup.traverse((o) => {
      if (!o.isInstancedMesh || !o.material?.name?.startsWith('glow_')) return;
      for (let i = 0; i < o.count; i++) o.setColorAt(i, tints[i % tints.length]);
      o.instanceColor.needsUpdate = true;
    });
    scene.add(tagGround(holeGroup));
  }
  return { kerbs: kerbs.length, drains: drains.length, manholes: manholes.length };
}

function nearCuriosity(world, x, z, r) {
  return (world.curiosities || []).some((c) => Math.hypot(x - c.x, z - c.z) < r);
}

// ---------------------------------------------------------------- puddles

// Standing water: irregular, soft-edged, mirror-dark. Each lies wholly in a
// road, wholly on paving or wholly in the mud, never across a kerb.
function layPuddles(scene, world, edges) {
  const list = []; // { x, y, z, a, b, yaw }
  const bounds = world.bounds || { minX: -130, maxX: 130, minZ: -130, maxZ: 130 };
  const clearOfKerbs = (x, z, r) => {
    const rd = edges.roadDepth(x, z).depth;
    if (rd > -r - KERB_W - 0.2 && rd < r + 0.2) return false; // crosses a road edge
    for (const p of edges.paved) {
      const d = edges.pavedDepth(p, x, z);
      if (d > -r - 0.3 && d < r + KERB_W + 0.2) return false; // crosses a paving edge
    }
    return true;
  };
  const tryAdd = (x, z, a, b, yaw, y) => {
    const r = Math.max(a, b);
    if (edges.inLandmark(x, z, r + 1) || nearCuriosity(world, x, z, r + 2.5)) return false;
    if (!clearOfKerbs(x, z, r)) return false;
    if (list.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(p.a, p.b) + r + 1)) return false;
    list.push({ x, y, z, a, b, yaw });
    return true;
  };
  // in the roads, mostly along the gutters, long with the road
  for (let i = 0, made = 0; i < 400 && made < 26; i++) {
    const r = edges.roads[Math.floor(rand() * edges.roads.length)];
    if (!r) break;
    const seg = Math.floor(rand() * (r.points.length - 1));
    const [ax, az] = r.points[seg];
    const [bx, bz] = r.points[seg + 1];
    const t = rand();
    const len = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    const b = 0.3 + rand() * Math.min(0.9, r.width * 0.15);
    const a = b * (1.3 + rand() * 1.6);
    const off = (rand() < 0.6 ? (rand() < 0.5 ? -1 : 1) * (r.width / 2 - b - 0.15) : (rand() - 0.5) * r.width * 0.4);
    const x = ax + (bx - ax) * t + nx * off;
    const z = az + (bz - az) * t + nz * off;
    if (edges.inPaved(x, z, { squaresOnly: true }) > -1) continue;
    if (tryAdd(x, z, a, b, Math.atan2(bx - ax, bz - az) + Math.PI / 2, Y_ROAD + 0.004)) made++;
  }
  // on the paving
  for (let i = 0, made = 0; i < 600 && made < 22; i++) {
    const p = edges.paved[Math.floor(rand() * edges.paved.length)];
    if (!p) break;
    let x;
    let z;
    if (p.shape === 'rect') {
      x = p.x + (rand() - 0.5) * p.w;
      z = p.z + (rand() - 0.5) * p.d;
    } else {
      const ang = rand() * Math.PI * 2;
      const rr = p.shape === 'circle' ? Math.sqrt(rand()) * p.r : p.r0 + rand() * (p.r1 - p.r0);
      x = p.x + Math.cos(ang) * rr;
      z = p.z + Math.sin(ang) * rr;
    }
    const a = 0.5 + rand() * 1.6;
    const b = a * (0.45 + rand() * 0.5);
    if (edges.pavedDepth(p, x, z) < a + KERB_W + 0.3) continue;
    if (tryAdd(x, z, a, b, rand() * Math.PI, Y_PAVED + 0.004)) made++;
  }
  // in the mud
  for (let i = 0, made = 0; i < 900 && made < 30; i++) {
    const x = bounds.minX + 6 + rand() * (bounds.maxX - bounds.minX - 12);
    const z = bounds.minZ + 6 + rand() * (bounds.maxZ - bounds.minZ - 12);
    const a = 0.8 + rand() * 2.8;
    const b = a * (0.4 + rand() * 0.5);
    if (edges.roadDepth(x, z).depth > -a - 1 || edges.inPaved(x, z) > -a - 1) continue;
    if (tryAdd(x, z, a, b, rand() * Math.PI, 0.006)) made++;
  }
  if (!list.length) return 0;

  const geo = puddleGeometry();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = softenGlints(shader.fragmentShader, '2.2');
  };
  mat.customProgramCacheKey = () => 'hm-puddle';
  const puddles = new THREE.InstancedMesh(geo, mat, list.length);
  puddles.name = 'ground_puddles';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  list.forEach((p, i) => {
    puddles.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.a, 1, p.b)));
  });
  puddles.instanceMatrix.needsUpdate = true;
  puddles.computeBoundingSphere();
  puddles.renderOrder = 1;
  scene.add(tagGround(puddles));
  return list.length;
}

// A unit puddle in the xz plane: a lumpy outline, opaque in the middle, fading at the rim.
function puddleGeometry() {
  const n = 14;
  const pos = [0, 0, 0];
  const col = [1, 1, 1, 0.97];
  const prng = mulberry32(77);
  const k = [0, 1, 2, 3].map(() => [prng() * 0.12, prng() * Math.PI * 2]);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let r = 1;
    k.forEach(([amp, ph], j) => (r += amp * Math.cos((j + 2) * t + ph)));
    for (const [f, alpha] of [
      [0.72, 0.95],
      [1.0, 0.0],
    ]) {
      pos.push(Math.cos(t) * r * f, 0, Math.sin(t) * r * f);
      col.push(1, 1, 1, alpha);
    }
  }
  const idx = [];
  for (let i = 0; i < n; i++) {
    const a = 1 + i * 2;
    const b = 1 + ((i + 1) % n) * 2;
    idx.push(0, b, a, a, b, b + 1, a, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- without the Blender textures

function groundTexture() {
  return canvasTexture(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#0b0c11';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        const v = 8 + Math.floor(rand() * 14);
        g.fillStyle = `rgb(${v},${v},${v + 4})`;
        g.fillRect(rand() * w, rand() * h, 2, 2);
      }
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.lineWidth = 2;
      for (let y = 0; y <= h; y += 32) {
        const off = (y / 32) % 2 ? 16 : 0;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
        for (let x = off; x <= w; x += 32) {
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x, y + 32);
          g.stroke();
        }
      }
    },
    { repeat: [70, 70] },
  );
}

function buildPlainGround(scene) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshStandardMaterial({ map: groundTexture(), color: 0x7a8090, roughness: 0.55, metalness: 0.25 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Puddles: darker, glossier discs that catch the neon.
  // (one instanced mesh: a single draw call for all of them)
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: 0.12, metalness: 0.6 });
  const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), puddleMat, 70);
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const pm = new THREE.Matrix4();
  for (let i = 0; i < 70; i++) {
    const r = 0.8 + rand() * 2.6;
    const pos = new THREE.Vector3((rand() - 0.5) * 220, 0.01, (rand() - 0.5) * 220);
    puddles.setMatrixAt(i, pm.compose(pos, flat, new THREE.Vector3(r, r * (0.5 + rand()), 1)));
  }
  scene.add(puddles);
}
