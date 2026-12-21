// Loads the Blender-made models (blender/build.py -> client/assets/*.glb).
// Every caller has a procedural fallback, so if the files are missing, slow or
// broken the world still renders, only plainer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TIMEOUT_MS = 40000;

function loadTexture(loader, name, url) {
  return loader.loadAsync(url).then((tex) => {
    tex.name = name;
    const colour = name === 'sky' || name.endsWith('_albedo') || name.endsWith('_emissive');
    tex.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (name !== 'sky') {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
    }
    return [name, tex];
  });
}

export class AssetLibrary {
  constructor(roots, textures = new Map()) {
    this.roots = roots; // name -> Object3D (the asset's root node)
    this.textures = textures; // name -> THREE.Texture (client/assets/tex/<name>.jpg)
  }

  has(name) {
    return this.roots.has(name);
  }

  // A texture baked or rendered by Blender (manifest "textures"), or null.
  // Colour maps (*_albedo, sky) are sRGB; the rest are data. All tile.
  texture(name) {
    return this.textures.get(name) ?? null;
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
    const texLoader = new THREE.TextureLoader();
    const fix = (u) => (u.startsWith('assets/') ? u : base + u);
    const [gltfs, texList] = await withTimeout(
      Promise.all([
        Promise.all(urls.map((u) => loader.loadAsync(fix(u)))),
        Promise.all(Object.entries(manifest.textures || {}).map(([name, u]) => loadTexture(texLoader, name, fix(u)))),
      ]),
      TIMEOUT_MS,
    );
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
    console.info(`[assets] ${roots.size} models, ${texList.length} textures, ${manifest.totalTriangles} triangles, Blender ${manifest.blender}`);
    return new AssetLibrary(roots, new Map(texList));
  } catch (err) {
    console.warn('[assets] using procedural models:', err.message);
    return null;
  }
}
