// Builds Hollowmere: wet black streets, gothic towers with dying neon,
// and the landmarks described in content/world.json. Landmark builders are
// keyed by `type`, so new content types only need a new builder here.
import * as THREE from 'three';

export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(1666);
const pick = (a) => a[Math.floor(rand() * a.length)];

function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.anisotropy = 4;
  return tex;
}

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

function glyphTexture(color, text) {
  return canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = 'rgba(0,0,0,0)';
    g.clearRect(0, 0, w, h);
    g.font = 'bold 40px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 12;
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2);
  });
}

// The Blender models (client/assets.js), or null to build everything from
// primitives. Set by buildWorld; item props and inscription stones use it too.
let lib = null;
const asset = (name) => lib?.clone(name) ?? null;
export function useAssets(assets) {
  lib = assets;
}

const SIGILS = ['ᚦᛟᛞ', '⛧ VOID', 'ᛉ OHM', '死 SIGNAL', 'NOX', 'ᚱᛖᛞ', 'REQUIEM', '∴ NULL', 'VIGIL', '冥 NET', 'ᛗᛖᛗ', 'ASH'];

export function buildWorld(scene, world, assets = null) {
  useAssets(assets);
  const colliders = []; // { x, z, r }
  const animated = []; // fn(t, dt)
  const lights = {};

  // ---------- ground ----------
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshStandardMaterial({ map: groundTexture(), color: 0x9aa0b0, roughness: 0.32, metalness: 0.55 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Puddles: darker, glossier discs that catch the neon.
  // (one instanced mesh: a single draw call for all of them)
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: 0.05, metalness: 0.9 });
  const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), puddleMat, 70);
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const pm = new THREE.Matrix4();
  for (let i = 0; i < 70; i++) {
    const r = 0.8 + rand() * 2.6;
    const pos = new THREE.Vector3((rand() - 0.5) * 220, 0.01, (rand() - 0.5) * 220);
    puddles.setMatrixAt(i, pm.compose(pos, flat, new THREE.Vector3(r, r * (0.5 + rand()), 1)));
  }
  scene.add(puddles);

  // ---------- towers ----------
  const keepClear = (x, z, pad) => {
    if (Math.abs(x) < 9 && z > -40 && z < 80) return false; // the processional road
    for (const l of world.landmarks) if (Math.hypot(x - l.x, z - l.z) < l.radius + pad) return false;
    for (const c of world.curiosities || []) if (Math.hypot(x - c.x, z - c.z) < 6) return false;
    for (const c of colliders) if (Math.hypot(x - c.x, z - c.z) < c.r + 4) return false;
    return true;
  };
  const tints = [0x9dff4f, 0xff2a3d, 0x7df9ff, 0xc06bff];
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

  // ---------- lamps ----------
  const lampPost = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.5, metalness: 0.8 });
  (world.lamps || []).forEach((p, i) => {
    const post = asset('lamp') || new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6), lampPost);
    post.position.set(p.x, post.isMesh ? 2.1 : 0, p.z);
    if (!post.isMesh) post.rotation.y = (p.x * 13 + p.z * 7) % Math.PI;
    const color = i % 3 === 0 ? 0x9dff4f : i % 3 === 1 ? 0x7df9ff : 0xff6a3d;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    bulb.position.set(p.x, 4.3, p.z);
    scene.add(post, bulb);
    colliders.push({ x: p.x, z: p.z, r: 0.4 });
    const phase = rand() * 100;
    animated.push((t) => {
      const dying = Math.sin(t * 0.7 + phase) > 0.92 && Math.sin(t * 31 + phase) > 0;
      bulb.visible = !dying;
    });
  });

  // ---------- landmarks ----------
  const builders = { gate: buildGate, cathedral: buildCathedral, market: buildMarket, pool: buildPool, antenna: buildAntenna, shrine: buildShrine, well: buildWell, shop: buildShop, home: buildHome };
  for (const l of world.landmarks) {
    const g = new THREE.Group();
    g.position.set(l.x, 0, l.z);
    (builders[l.type] || buildMonolith)(g, l, { animated, colliders, lights, model: asset(l.type) });
    scene.add(g);
  }

  // ---------- curiosities: faint, so they reward looking ----------
  for (const c of world.curiosities || []) {
    const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), new THREE.MeshBasicMaterial({ color: 0xd9d4c7, transparent: true, opacity: 0.7, toneMapped: false }));
    let hover = 0.8;
    const thing = asset(`curio_${c.id}`);
    if (thing) {
      thing.position.set(c.x, 0, c.z);
      thing.rotation.y = Math.atan2(-c.x, -c.z); // turned toward the middle of the city
      scene.add(thing);
      hover = new THREE.Box3().setFromObject(thing).max.y + 0.45; // the mote marks it from above
    }
    mote.position.set(c.x, hover, c.z);
    scene.add(mote);
    const phase = rand() * 10;
    animated.push((t) => {
      mote.position.y = hover + Math.sin(t * 1.3 + phase) * 0.15;
      mote.rotation.y = t * 0.8;
      mote.material.opacity = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.9 + phase));
    });
  }

  return {
    colliders,
    lights,
    homeGroup: scene.getObjectByName('atrax_home'),
    update(t, dt) {
      for (const fn of animated) fn(t, dt);
    },
  };
}

// ---------------------------------------------------------------- builders
const stone = () => new THREE.MeshStandardMaterial({ color: 0x15151b, roughness: 0.85, metalness: 0.15 });
const iron = () => new THREE.MeshStandardMaterial({ color: 0x0e0f13, roughness: 0.4, metalness: 0.85 });
const glow = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false });

function addLight(g, l, ctx, intensity = 40, distance = 40, y = 6) {
  const light = new THREE.PointLight(l.color, intensity, distance, 1.6);
  light.position.set(0, y, 0);
  g.add(light);
  ctx.lights[l.id] = light;
  return light;
}

function buildGate(g, l, ctx) {
  for (const s of [-1, 1]) ctx.colliders.push({ x: l.x + s * 6, z: l.z, r: 1.6 });
  if (ctx.model) {
    g.add(ctx.model);
    // the ruined curtain wall either side
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) ctx.colliders.push({ x: l.x + s * (9 + i * 2.3), z: l.z - 0.2 * i, r: 1.2 });
  } else {
    const mat = stone();
    for (const s of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 11, 2.2), mat);
      pillar.position.set(s * 6, 5.5, 0);
      pillar.rotation.z = s * -0.03;
      g.add(pillar);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(6, 1.1, 8, 24, Math.PI), mat);
    arch.position.y = 11;
    g.add(arch);
    // A broken chunk of the arch lies on the ground.
    const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4), mat);
    rubble.position.set(4, 0.8, 3);
    g.add(rubble);
  }
  const sigils = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ map: glyphTexture(l.color, pick(SIGILS)), transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    s.position.set((i % 2 ? 1 : -1) * 6, 3 + i * 1.6, 1.15);
    g.add(s);
    sigils.push(s);
  }
  const light = addLight(g, l, ctx, 55, 34, 8);
  ctx.animated.push((t) => {
    const beat = Math.max(0, Math.sin(t * 2.4)) ** 6; // a failing heartbeat
    sigils.forEach((s, i) => (s.material.opacity = 0.25 + 0.75 * (Math.sin(t * 9 + i) > -0.6 ? beat + 0.3 : 0)));
    light.intensity = 25 + 50 * beat;
  });
}

function buildCathedral(g, l, ctx) {
  if (ctx.model) {
    g.add(ctx.model);
    for (const s of [-1, 1]) for (const z of [-18, -12, -6, 0]) ctx.colliders.push({ x: l.x + s * 12, z: l.z + z, r: 1.3 }); // buttresses
    ctx.colliders.push({ x: l.x, z: l.z - 24, r: 8 }); // apse
  } else {
    const mat = stone();
    const nave = new THREE.Mesh(new THREE.BoxGeometry(16, 18, 30), mat);
    nave.position.set(0, 9, -6);
    g.add(nave);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(12, 9, 4), mat);
    roof.position.set(0, 22, -6);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(0.95, 1, 1.9);
    g.add(roof);
    for (const s of [-1, 1]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 34, 6), mat);
      tower.position.set(s * 10, 17, 9);
      g.add(tower);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(4.2, 22, 4), iron());
      spire.position.set(s * 10, 45, 9);
      spire.rotation.y = Math.PI / 4;
      g.add(spire);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), glow(0xff2a3d));
      tip.position.set(s * 10, 56.5, 9);
      g.add(tip);
    }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6), glow(0x030304));
    door.position.set(0, 3, 9.06);
    g.add(door);
  }
  for (const s of [-1, 1]) ctx.colliders.push({ x: l.x + s * 10, z: l.z + 9, r: 4.5 });
  ctx.colliders.push({ x: l.x, z: l.z - 6, r: 11 });
  ctx.colliders.push({ x: l.x, z: l.z - 16, r: 11 });
  // Rose window of static and screen-saints along the facade.
  const staticCanvas = document.createElement('canvas');
  staticCanvas.width = staticCanvas.height = 64;
  const sg = staticCanvas.getContext('2d');
  const staticTex = new THREE.CanvasTexture(staticCanvas);
  staticTex.colorSpace = THREE.SRGBColorSpace;
  const rose = new THREE.Mesh(new THREE.CircleGeometry(4, 32), new THREE.MeshBasicMaterial({ map: staticTex, color: 0x7df9ff, toneMapped: false }));
  rose.position.set(0, 13, 9.05);
  g.add(rose);
  const saints = [];
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 5), new THREE.MeshBasicMaterial({ map: staticTex, color: i % 2 ? 0xc06bff : 0x7df9ff, toneMapped: false }));
    pane.position.set(i * 3.2, 7, 9.05);
    g.add(pane);
    saints.push(pane);
  }
  const light = addLight(g, l, ctx, 70, 45, 10);
  light.position.z = 16;
  let acc = 0;
  ctx.animated.push((t, dt) => {
    acc += dt;
    if (acc > 0.08) {
      acc = 0;
      const img = sg.createImageData(64, 64);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      // A faint figure in the static: the saint.
      for (let y = 14; y < 56; y++) for (let x = 26; x < 38; x++) {
        const k = (y * 64 + x) * 4;
        if (Math.hypot(x - 32, y - 20) < 6 || (y > 26 && Math.abs(x - 32) < 6 - (y - 26) * -0.1)) img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.min(255, img.data[k] * 0.4 + 150);
      }
      sg.putImageData(img, 0, 0);
      staticTex.needsUpdate = true;
    }
    rose.material.opacity = 1;
    light.intensity = 55 + Math.sin(t * 1.7) * 12;
  });
}

function buildMarket(g, l, ctx) {
  const tarpColors = [0x1d2a12, 0x2a0d12, 0x101d26];
  const lanterns = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.3;
    const r = 6 + rand() * 7;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const stall = new THREE.Group();
    stall.position.set(x, 0, z);
    stall.rotation.y = -a + Math.PI / 2;
    const tarpColor = pick(tarpColors);
    const model = asset('market_stall');
    if (model) {
      const cloth = model.getObjectByName('MS_Tarp');
      if (cloth?.material) {
        cloth.material = cloth.material.clone();
        cloth.material.color.set(tarpColor).multiplyScalar(2.2);
      }
      stall.add(model);
    } else {
      const table = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 1.4), stone());
      table.position.y = 0.5;
      const tarp = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), new THREE.MeshStandardMaterial({ color: tarpColor, side: THREE.DoubleSide, roughness: 0.9 }));
      tarp.position.set(0, 2.8, 0.2);
      tarp.rotation.x = -Math.PI / 2 + 0.35;
      for (const s of [-1.6, 1.6]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3), iron());
        pole.position.set(s, 1.5, -0.6);
        stall.add(pole);
      }
      stall.add(table, tarp);
    }
    for (let k = 0; k < 3; k++) {
      const lan = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), glow(0x9dff4f));
      lan.position.set(-1 + k, 2.2, 0.6);
      stall.add(lan);
      lanterns.push({ m: lan, phase: rand() * 10 });
    }
    g.add(stall);
    ctx.colliders.push({ x: l.x + x, z: l.z + z, r: 1.7 });
  }
  const light = addLight(g, l, ctx, 45, 32, 4);
  ctx.animated.push((t) => {
    for (const { m, phase } of lanterns) {
      m.position.y = 2.2 + Math.sin(t * 1.5 + phase) * 0.08;
      m.material.color.setHSL(0.27, 1, 0.45 + 0.2 * Math.sin(t * 2 + phase));
    }
    light.intensity = 38 + Math.sin(t * 5.3) * 6;
  });
}

function buildPool(g, l, ctx) {
  const water = new THREE.Mesh(new THREE.CircleGeometry(l.radius, 48), new THREE.MeshStandardMaterial({ color: 0x02030a, roughness: 0.04, metalness: 0.95, transparent: true, opacity: 0.93 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.05;
  g.add(water);
  const rimModel = asset('pool_rim');
  if (rimModel) {
    rimModel.scale.setScalar(l.radius / 20); // modelled at radius 20
    g.add(rimModel);
  } else {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(l.radius, 0.35, 6, 48), stone());
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.2;
    g.add(rim);
  }
  const blinkers = [];
  for (let i = 0; i < 26; i++) {
    const x = (rand() - 0.5) * l.radius * 1.4;
    const z = (rand() - 0.5) * l.radius * 1.4;
    if (Math.hypot(x, z) > l.radius - 2) continue;
    const h = 0.6 + rand() * 1.6;
    let rack = asset('server_rack');
    if (rack) {
      rack.scale.set(1, h, 1); // modelled a metre tall, standing on y=0
      rack.position.set(x, -0.1 - h / 2, z);
    } else {
      rack = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 1.8), iron());
      rack.position.set(x, -0.1, z);
    }
    rack.rotation.y = rand() * 0.4;
    g.add(rack);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.12), glow(rand() < 0.8 ? 0x3a7bff : 0xff2a3d));
    led.position.set(x, 0.08, z + 0.6);
    g.add(led);
    blinkers.push({ m: led, phase: rand() * 10, speed: 1 + rand() * 6 });
  }
  const light = addLight(g, l, ctx, 50, 40, 3);
  ctx.animated.push((t) => {
    for (const b of blinkers) b.m.visible = Math.sin(t * b.speed + b.phase) > -0.2;
    light.intensity = 40 + Math.sin(t * 0.8) * 10;
  });
}

function buildAntenna(g, l, ctx) {
  if (ctx.model) g.add(ctx.model);
  else {
    const bone = new THREE.MeshStandardMaterial({ color: 0x8c8370, roughness: 0.9, metalness: 0.05 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.4, 40, 8), iron());
    mast.position.y = 20;
    g.add(mast);
    for (let i = 0; i < 14; i++) {
      const y = 4 + i * 2.4;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(3 - i * 0.16, 0.12, 6, 16, Math.PI * 1.3), bone);
      rib.position.y = y;
      rib.rotation.set(Math.PI / 2 + 0.25, 0, (i * Math.PI) / 3.5);
      g.add(rib);
    }
  }
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 10), glow(0xff9b2a));
  tip.position.y = 41;
  g.add(tip);
  ctx.colliders.push({ x: l.x, z: l.z, r: 3 });
  const light = addLight(g, l, ctx, 60, 50, 38);
  ctx.animated.push((t) => {
    const p = 0.5 + 0.5 * Math.sin(t * 3.2);
    tip.scale.setScalar(0.8 + p * 0.5);
    light.intensity = 30 + p * 60;
  });
}

function buildShrine(g, l, ctx) {
  ctx.colliders.push({ x: l.x, z: l.z, r: 2.6 });
  const light = addLight(g, l, ctx, 35, 22, 3);
  ctx.animated.push((t) => {
    light.intensity = 28 + Math.sin(t * 7) * 3 + Math.sin(t * 13) * 2;
  });
  if (ctx.model) {
    g.add(ctx.model);
    return;
  }
  const bone = new THREE.MeshStandardMaterial({ color: 0x9a907c, roughness: 0.85 });
  for (let layer = 0; layer < 5; layer++) {
    const n = 9 - layer * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 2.2 - layer * 0.42;
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), bone);
      skull.position.set(Math.cos(a) * r, 0.3 + layer * 0.55, Math.sin(a) * r);
      skull.scale.set(1, 0.9, 1.15);
      g.add(skull);
      if ((i + layer) % 2 === 0) {
        const eye = new THREE.Mesh(new THREE.CircleGeometry(0.07, 8), glow(0xc06bff));
        eye.position.set(Math.cos(a) * (r + 0.33), 0.33 + layer * 0.55, Math.sin(a) * (r + 0.33));
        eye.lookAt(Math.cos(a) * 10, 0.33 + layer * 0.55, Math.sin(a) * 10);
        g.add(eye);
      }
    }
  }
  const candles = [];
  for (let i = 0; i < 12; i++) {
    const a = rand() * Math.PI * 2;
    const r = 3 + rand() * 1.5;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3 + rand() * 0.3), glow(0xc06bff));
    c.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r);
    g.add(c);
    candles.push(c);
  }
}

function buildWell(g, l, ctx) {
  if (ctx.model) g.add(ctx.model);
  else {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 1.1, 20, 1, true), stone());
    ring.position.y = 0.55;
    ring.material.side = THREE.DoubleSide;
    g.add(ring);
    const dark = new THREE.Mesh(new THREE.CircleGeometry(1.55, 20), glow(0x000000));
    dark.rotation.x = -Math.PI / 2;
    dark.position.y = 0.4;
    g.add(dark);
  }
  const cable = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.05, 6, 32), glow(0x7df9ff));
  cable.rotation.x = Math.PI / 2;
  cable.position.y = 0.9;
  g.add(cable);
  ctx.colliders.push({ x: l.x, z: l.z, r: 1.9 });
  ctx.animated.push((t) => {
    cable.material.color.setHSL(0.5, 1, 0.35 + 0.25 * Math.sin(t * 1.1));
  });
}

// A storefront facing the high street (which runs east-west along z = 36).
function buildShop(g, l, ctx) {
  const faceSouth = l.z < 36; // rows on either side of the street face it
  g.rotation.y = faceSouth ? 0 : Math.PI;
  const height = 7 + rand() * 3;
  if (ctx.model) g.add(ctx.model);
  else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(9, height, 7), stone());
    body.position.set(0, height / 2, -1.5);
    g.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(6.6, 4, 4), iron());
    roof.position.set(0, height + 2, -1.5);
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.8;
    g.add(roof);
  }
  const glass = new THREE.Color(l.color).multiplyScalar(0.55);
  const window_ = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.6), new THREE.MeshBasicMaterial({ color: glass, transparent: true, opacity: 0.2, toneMapped: false, depthWrite: false }));
  window_.position.set(-0.8, 2.2, 2.02);
  g.add(window_);
  if (!ctx.model) {
    const mullion = iron();
    for (const x of [-2.2, -0.8, 0.6]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.7, 0.06), mullion);
      bar.position.set(x, 2.2, 2.05);
      g.add(bar);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.09, 0.06), mullion);
    rail.position.set(-0.8, 2.6, 2.05);
    g.add(rail);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.6), glow(0x050506));
    door.position.set(3.1, 1.3, 2.02);
    g.add(door);
    const awning = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 1.8), new THREE.MeshStandardMaterial({ color: 0x1a0a0e, side: THREE.DoubleSide, roughness: 0.9 }));
    awning.position.set(0, 4.1, 2.7);
    awning.rotation.x = -Math.PI / 2 + 0.5;
    g.add(awning);
  }
  // warm light spilling from inside, so the street in front of each shop is lit
  const spill = new THREE.PointLight(l.color, 6, 9, 1.8);
  spill.position.set(-0.8, 2, 3.2);
  g.add(spill);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshBasicMaterial({ map: glyphTexture(l.color, l.name.replace(/^The /, '').toUpperCase()), transparent: true, toneMapped: false }));
  sign.position.set(0, 5.65, ctx.model ? 2.16 : 2.05); // in front of the timber frame
  g.add(sign);
  // The shopkeeper: a still silhouette behind the glass.
  const keeper = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 4, 8), new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 1 }));
  keeper.position.set(-0.8, 1.1, 1.4);
  g.add(keeper);
  const eyes = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.05), glow(l.color));
  eyes.position.set(-0.8, 1.75, 1.76);
  g.add(eyes);
  const side = faceSouth ? -1 : 1;
  ctx.colliders.push({ x: l.x, z: l.z + side * 1.5, r: 4.6 });
  const phase = rand() * 10;
  ctx.animated.push((t) => {
    window_.material.opacity = 0.17 + 0.06 * Math.sin(t * 1.3 + phase);
    eyes.visible = Math.sin(t * 0.6 + phase) > -0.95; // the keeper blinks
    keeper.rotation.y = Math.sin(t * 0.2 + phase) * 0.4;
  });
}

// Atrax's home: an open-fronted house so visitors can see how it is furnished.
// Spots are in the group's local space (the open front faces +z). `at` is the
// surface a thing stands on, or for `hang` the wall it hangs against; `yaw`
// turns it to face into the room.
const MODEL_SPOTS = {
  hearth: { at: [0, 0.225, -2.05] }, // on the boards before the fire
  mantel: { at: [0, 1.94, -2.35] },
  table: { at: [1.5, 0.97, -0.6] },
  shelf: { at: [-2.55, 1.755, -1.2], yaw: Math.PI / 2 },
  window: { at: [2.62, 1.65, -1.6], yaw: -Math.PI / 2 },
  wall: { at: [-1.75, 2.5, -2.8], hang: true },
  corner: { at: [-2.25, 0.225, -2.25], yaw: Math.PI / 4 },
  doorstep: { at: [1.4, 0.225, 2.5] },
};
const PRIMITIVE_SPOTS = {
  hearth: { at: [0, 0.2, -2.0] },
  mantel: { at: [0, 1.3, -2.6] }, // on top of the hearth block
  table: { at: [1.6, 0.2, -0.6] },
  shelf: { at: [-2.5, 1.6, -1.2], yaw: Math.PI / 2 },
  window: { at: [2.5, 1.5, -1.6], yaw: -Math.PI / 2 },
  wall: { at: [-1.4, 2.4, -2.8], hang: true },
  corner: { at: [-2.3, 0.2, -2.3], yaw: Math.PI / 4 },
  doorstep: { at: [0.9, 0.2, 2.4] },
};

// Set an item prop in its spot so it stands on the surface (or hangs flat on
// the wall), whatever its own size. Returns false for an unknown spot.
export function placeHomeItem(homeGroup, prop, spot) {
  const s = (homeGroup.userData.spots || MODEL_SPOTS)[spot];
  if (!s) return false;
  prop.rotation.y = s.yaw || 0;
  prop.position.set(0, 0, 0);
  prop.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(prop);
  const [x, y, z] = s.at;
  if (s.hang) prop.position.set(x, y - (box.min.y + box.max.y) / 2, z - box.min.z + 0.01);
  else prop.position.set(x, y - box.min.y, z);
  return true;
}

function buildHome(g, l, ctx) {
  g.name = 'atrax_home';
  g.rotation.y = -Math.PI / 2; // open side faces west, toward the road
  let emberZ = -2.29;
  if (ctx.model) {
    g.add(ctx.model);
    g.userData.spots = MODEL_SPOTS;
    emberZ = -2.795; // against the soot at the back of the firebox
  } else {
    g.userData.spots = PRIMITIVE_SPOTS;
    const mat = stone();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.2, 6.4), mat);
    floor.position.y = 0.1;
    g.add(floor);
    const back = new THREE.Mesh(new THREE.BoxGeometry(6.4, 4.4, 0.4), mat);
    back.position.set(0, 2.2, -3);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.4, 6.4), mat);
    left.position.set(-3, 2.2, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.4, 6.4), mat);
    right.position.set(3, 2.2, 0);
    g.add(back, left, right);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 3, 4), iron());
    roof.position.y = 5.9;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 0.6), new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.9 }));
    hearth.position.set(0, 0.7, -2.6);
    g.add(hearth);
  }
  const ember = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), glow(0x220800));
  ember.position.set(0, 0.55, emberZ);
  g.add(ember);
  // A porch lantern that always burns, so travellers can find the door.
  const porch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), glow(0xffb36b));
  porch.position.set(2.7, ctx.model ? 3.5 : 3.4, 3.2);
  g.add(porch);
  const porchLight = new THREE.PointLight(0xffb36b, 4, 10, 1.8);
  porchLight.position.copy(porch.position);
  g.add(porchLight);
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(ctx.model ? 4.6 : 6.4, 0.06, 0.25), glow(0x3a1a08));
  threshold.position.set(0, 0.22, 3.1);
  g.add(threshold);
  const lamp = new THREE.PointLight(0xffb36b, 0, 12, 1.8);
  lamp.position.set(0, 2.6, 0);
  g.add(lamp);
  ctx.lights[l.id] = lamp;
  const props = new THREE.Group();
  props.name = 'home_props';
  g.add(props);
  ctx.colliders.push({ x: l.x + 1.5, z: l.z, r: 3.4 });
  ctx.animated.push((t) => {
    const warmth = props.children.length; // a furnished home is a warmer home
    lamp.intensity = (2 + Math.min(28, warmth * 4)) * (0.9 + 0.1 * Math.sin(t * 6));
    porchLight.intensity = 3.5 + 0.5 * Math.sin(t * 3.1);
    ember.material.color.setRGB(0.15 + Math.min(0.85, warmth * 0.12), 0.04 + Math.min(0.3, warmth * 0.04), 0);
  });
}

// One small mesh per item category; the home shows what Atrax chose.
export function makeItemProp(category) {
  const model = asset(`item_${category}`) || asset('item_relic');
  if (model) {
    const g = new THREE.Group();
    g.add(model);
    return g;
  }
  const g = new THREE.Group();
  const m = (geo, mat) => {
    const mesh = new THREE.Mesh(geo, mat);
    g.add(mesh);
    return mesh;
  };
  switch (category) {
    case 'clock':
      m(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 16), iron()).rotation.x = Math.PI / 2;
      m(new THREE.CircleGeometry(0.22, 16), glow(0xffb36b)).position.z = 0.06;
      break;
    case 'book':
      m(new THREE.BoxGeometry(0.45, 0.12, 0.32), new THREE.MeshStandardMaterial({ color: 0x3a0d12, roughness: 0.8 }));
      break;
    case 'vial':
      m(new THREE.CylinderGeometry(0.08, 0.1, 0.35, 10), glow(0x9dff4f, 0.85)).position.y = 0.17;
      break;
    case 'plant': {
      m(new THREE.CylinderGeometry(0.18, 0.14, 0.25, 10), stone()).position.y = 0.12;
      m(new THREE.SphereGeometry(0.25, 10, 8), glow(0xb8f5c8, 0.9)).position.y = 0.42;
      break;
    }
    case 'lamp':
      m(new THREE.SphereGeometry(0.16, 10, 8), glow(0xffb36b)).position.y = 0.3;
      m(new THREE.CylinderGeometry(0.03, 0.06, 0.3), iron()).position.y = 0.1;
      break;
    case 'banner':
      m(new THREE.PlaneGeometry(0.9, 1.8), new THREE.MeshStandardMaterial({ color: 0x6a0a14, side: THREE.DoubleSide, emissive: 0x2a0004 }));
      break;
    case 'bell':
      m(new THREE.ConeGeometry(0.18, 0.28, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide })).position.y = 0.14;
      break;
    case 'furniture':
      m(new THREE.BoxGeometry(0.7, 0.5, 0.7), new THREE.MeshStandardMaterial({ color: 0x1c1418, roughness: 0.7 })).position.y = 0.25;
      break;
    case 'art':
      m(new THREE.PlaneGeometry(1.0, 0.7), new THREE.MeshBasicMaterial({ color: 0x7df9ff, transparent: true, opacity: 0.6, toneMapped: false }));
      break;
    default:
      m(new THREE.OctahedronGeometry(0.18), glow(0xc06bff));
  }
  return g;
}

function buildMonolith(g, l, ctx) {
  const mono = new THREE.Mesh(new THREE.BoxGeometry(2, 8, 1), stone());
  mono.position.y = 4;
  g.add(mono);
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 7, 1.02), glow(l.color || '#7df9ff'));
  seam.position.y = 4;
  g.add(seam);
  ctx.colliders.push({ x: l.x, z: l.z, r: 1.4 });
}

// Inscriptions: a standing slab with glowing words.
export function makeInscriptionStone(ins) {
  const g = new THREE.Group();
  g.position.set(ins.x, 0, ins.z);
  g.rotation.y = (ins.x * 7 + ins.z * 3) % Math.PI;
  const model = asset('inscription_stone'); // a pointed stele on a plinth, its face at z=0.125
  if (model) g.add(model);
  else {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 0.25), new THREE.MeshStandardMaterial({ color: 0x121216, roughness: 0.9 }));
    slab.position.y = 0.8;
    slab.rotation.z = 0.04;
    g.add(slab);
  }
  const lines = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.9), new THREE.MeshBasicMaterial({ map: runeLinesTexture(), transparent: true, toneMapped: false, color: 0xff4a3d }));
  lines.position.set(model ? -0.035 : 0, model ? 0.95 : 0.9, 0.135);
  lines.rotation.z = 0.04;
  g.add(lines);
  return g;
}

let _runeTex = null;
function runeLinesTexture() {
  if (_runeTex) return _runeTex;
  _runeTex = canvasTexture(128, 128, (gctx, w, h) => {
    gctx.clearRect(0, 0, w, h);
    gctx.strokeStyle = '#fff';
    gctx.shadowColor = '#fff';
    gctx.shadowBlur = 6;
    gctx.lineWidth = 3;
    for (let y = 18; y < h - 10; y += 18) {
      let x = 12;
      while (x < w - 16) {
        const len = 6 + rand() * 14;
        gctx.beginPath();
        gctx.moveTo(x, y + (rand() - 0.5) * 4);
        gctx.lineTo(x + len, y + (rand() - 0.5) * 4);
        gctx.stroke();
        x += len + 5;
      }
    }
  });
  return _runeTex;
}
