// Loads the Blender-made models (blender/build.py -> client/assets/*.glb).
// Every caller has a procedural fallback, so if the files are missing, slow or
// broken the world still renders, only plainer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TIMEOUT_MS = 25000;

export class AssetLibrary {
  constructor(roots) {
    this.roots = roots; // name -> Object3D (the asset's root node)
  }

  has(name) {
    return this.roots.has(name);
  }

  // A cheap copy: shares geometry and materials with the original.
  clone(name) {
    const root = this.roots.get(name);
    if (!root) return null;
    const copy = root.clone(true);
    copy.position.set(0, 0, 0);
    copy.rotation.set(0, 0, 0);
    copy.scale.set(1, 1, 1);
    copy.name = name;
    return copy;
  }

  // The single mesh of a one-material asset, for InstancedMesh.
  mesh(name) {
    let found = null;
    this.roots.get(name)?.traverse((o) => {
      if (!found && o.isMesh) found = o;
    });
    return found;
  }
}

const glowCache = new Map();
function convertMaterial(m) {
  // Materials named glow_* are emissive signals: render them unlit and
  // un-tonemapped so the bloom pass picks them up, as the procedural ones are.
  if (m.name?.startsWith('glow_')) {
    if (!glowCache.has(m.name)) {
      const color = m.emissive && m.emissive.getHex() !== 0 ? m.emissive.clone() : m.color.clone();
      glowCache.set(m.name, new THREE.MeshBasicMaterial({ color, toneMapped: false, name: m.name }));
    }
    return glowCache.get(m.name);
  }
  if (m.map) m.map.anisotropy = 4;
  return m;
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);
}

export async function loadAssets(base = 'assets/') {
  try {
    const res = await withTimeout(fetch(`${base}manifest.json`, { cache: 'no-cache' }), TIMEOUT_MS);
    if (!res.ok) throw new Error(`manifest ${res.status}`);
    const manifest = await res.json();
    const loader = new GLTFLoader();
    const urls = Object.values(manifest.files || {});
    const gltfs = await withTimeout(Promise.all(urls.map((u) => loader.loadAsync(u.startsWith('assets/') ? u : base + u))), TIMEOUT_MS);
    const roots = new Map();
    for (const gltf of gltfs) {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (o.isMesh) {
          o.material = Array.isArray(o.material) ? o.material.map(convertMaterial) : convertMaterial(o.material);
        }
      });
      for (const child of gltf.scene.children) roots.set(child.name, child);
    }
    console.info(`[assets] ${roots.size} models, ${manifest.totalTriangles} triangles, Blender ${manifest.blender}`);
    return new AssetLibrary(roots);
  } catch (err) {
    console.warn('[assets] using procedural models:', err.message);
    return null;
  }
}
