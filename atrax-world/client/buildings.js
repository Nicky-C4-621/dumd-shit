// The city's towers and tenements, between and around the landmarks.
import * as THREE from 'three';
import { mulberry32, canvasTexture, glyphTexture, NEON, SIGILS } from './util.js';

const rand = mulberry32(202);
const pick = (a) => a[Math.floor(rand() * a.length)];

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

// ctx: { lib (AssetLibrary or null), layout, colliders, animated, lights }
export function buildBuildings(scene, world, ctx) {
  const { lib, layout, colliders, animated } = ctx;
  // ---------- towers ----------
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
