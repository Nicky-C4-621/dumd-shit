// The ground Hollowmere stands on: content/world.json "ground" (see layout.js)
// says where the roads and paved places are; this module lays them.
import * as THREE from 'three';
import { mulberry32, canvasTexture } from './util.js';

const rand = mulberry32(101);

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

// ctx: { lib (AssetLibrary or null), layout, colliders, animated, lights }
export function buildGround(scene, world, ctx) {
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
}
