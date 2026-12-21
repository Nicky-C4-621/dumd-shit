// Small helpers shared by the city builders (scene.js, ground.js,
// buildings.js, clutter.js).
import * as THREE from 'three';

// A seeded random generator, so every visitor sees the same city. Each builder
// uses its own seed, so changing one part of the city never reshuffles another.
export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The city's neon: bile green, blood red, cold cyan, violet.
export const NEON = [0x9dff4f, 0xff2a3d, 0x7df9ff, 0xc06bff];
export const SIGILS = ['ᚦᛟᛞ', '⛧ VOID', 'ᛉ OHM', '死 SIGNAL', 'NOX', 'ᚱᛖᛞ', 'REQUIEM', '∴ NULL', 'VIGIL', '冥 NET', 'ᛗᛖᛗ', 'ASH'];

export function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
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

export function glyphTexture(color, text) {
  return canvasTexture(256, 64, (g, w, h) => {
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

// Many copies of one Blender asset in a handful of draw calls: one
// InstancedMesh per mesh (and so per material) in the asset, all sharing the
// same instance matrices. Returns a Group, or null if the asset is missing.
export function instanceAsset(lib, name, matrices) {
  const root = lib?.roots.get(name);
  if (!root || !matrices.length) return null;
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const group = new THREE.Group();
  group.name = `${name}_x${matrices.length}`;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const local = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
    const im = new THREE.InstancedMesh(o.geometry.clone().applyMatrix4(local), o.material, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.name = o.name;
    group.add(im);
  });
  return group;
}

// A placement matrix: position on the ground, turned about y, uniform or xyz scale.
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
export function placeMatrix(x, y, z, yaw = 0, scale = 1) {
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromAxisAngle(_up, yaw), s);
}
