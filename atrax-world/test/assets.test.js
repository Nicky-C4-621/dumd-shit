// The contract between the Blender pipeline (blender/build.py) and the code
// that uses its output: every place, curiosity and item has a model, the
// characters carry the node names the client animates, and the committed
// files are the ones the manifest describes.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readContent } from './helpers.js';

const dir = path.join(ROOT, 'client', 'assets');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

// The JSON chunk of a .glb (binary glTF 2.0).
function glbJson(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  assert.equal(buf.readUInt32LE(4), 2);
  const length = buf.readUInt32LE(12);
  assert.equal(buf.toString('ascii', 16, 20), 'JSON');
  return JSON.parse(buf.toString('utf8', 20, 20 + length));
}

test('manifest files exist and their ?v= hashes match their bytes', () => {
  for (const [name, url] of Object.entries(manifest.files)) {
    const [rel, query] = url.split('?');
    const data = fs.readFileSync(path.join(ROOT, 'client', rel));
    assert.equal(data.length, manifest.bytes[name], `${name} size`);
    const sha = crypto.createHash('sha1').update(data).digest('hex').slice(0, 10);
    assert.equal(query, `v=${sha}`, `${name} hash: rebuild with npm run assets`);
  }
});

test('baked textures and the sky exist and match their hashes', () => {
  const textures = manifest.textures || {};
  assert.ok(textures.sky, 'the sky panorama (blender/hmkit/sky.py)');
  for (const [name, url] of Object.entries(textures)) {
    const [rel, query] = url.split('?');
    const data = fs.readFileSync(path.join(ROOT, 'client', rel));
    assert.equal(data.length, manifest.textureBytes[name], `${name} size`);
    const sha = crypto.createHash('sha1').update(data).digest('hex').slice(0, 10);
    assert.equal(query, `v=${sha}`, `${name} hash: rebuild with npm run assets`);
  }
  const mb = Object.values(manifest.textureBytes || {}).reduce((s, b) => s + b, 0) / 1e6;
  assert.ok(mb < 6, `${mb.toFixed(1)} MB of textures`);
});

test('the ground, the building kit and the clutter are built, with their textures', () => {
  // the client lays the plain city instead if any of these is missing, so a
  // half-finished build would pass unnoticed without this
  const sets = ['cobble', 'flagstone', 'mud'].flatMap((s) => ['albedo', 'normal', 'orm'].map((m) => `${s}_${m}`));
  const facades = ['gothic', 'concrete'].flatMap((f) => [`facade_${f}_albedo`, `facade_${f}_normal`, `facade_${f}_mask`, `facade_${f}_plain_albedo`, `facade_${f}_plain_normal`]);
  const textures = [...sets, 'macro', ...facades, 'roof_slate_albedo', 'roof_slate_normal'];
  const missingTex = textures.filter((t) => !manifest.textures?.[t]);
  assert.deepEqual(missingTex, [], 'textures missing: run npm run assets (without --no-bake)');
  const models = {
    ground: ['kerb', 'drain', 'manhole'],
    buildings: ['narrow', 'tenement', 'corner', 'tower', 'block', 'highrise', 'ruin', 'sil_spire', 'sil_slab', 'sil_crown'].map((v) => `bldg_${v}`),
    clutter: ['grave_cross', 'grave_slab', 'grave_obelisk', 'fence_iron', 'fence_post', 'tree_dead_a', 'tree_dead_b', 'tree_dead_c',
      'rubble_a', 'rubble_b', 'column_fallen', 'drum_rusty', 'drum_burning', 'crates', 'bollard', 'steam_vent', 'cable_coil',
      'cart_broken', 'candles', 'grass_dead'],
  };
  for (const [file, names] of Object.entries(models)) {
    for (const n of names) assert.equal(manifest.assets[n]?.file, file, `${n} should be in ${file}.glb`);
  }
});

test('every landmark type, curiosity and item category has a model', () => {
  const world = readContent('world.json');
  const city = readContent('city.json');
  const byType = { gate: 'gate', cathedral: 'cathedral', market: 'market_stall', pool: 'pool_rim', antenna: 'antenna', shrine: 'shrine', well: 'well' };
  const need = new Set(['knight', 'traveller', 'shop', 'home', 'lamp', 'tower_crown', 'server_rack', 'inscription_stone']);
  for (const l of world.landmarks) if (byType[l.type]) need.add(byType[l.type]);
  for (const c of world.curiosities) need.add(`curio_${c.id}`);
  for (const s of city.shops) for (const w of s.wares) need.add(`item_${w.category}`);
  const missing = [...need].filter((n) => !manifest.assets[n]);
  assert.deepEqual(missing, []);
});

test('characters carry the node names the client animates', () => {
  const nodes = new Set(glbJson(path.join(dir, 'characters.glb')).nodes.map((n) => n.name));
  for (const n of ['K_Body', 'K_Head', 'K_ArmL', 'K_ArmR', 'K_Sword', 'K_Rune', 'K_Visor', 'K_Cape', 'K_Tabard', 'K_Lantern'])
    assert.ok(nodes.has(n), `knight: ${n}`);
  for (const n of ['T_Cloak', 'T_Eyes', 'T_Hem', 'T_Lantern', 'T_LanternCore']) assert.ok(nodes.has(n), `traveller: ${n}`);
});

test('each asset is a root node in its file, and budgets hold', () => {
  const roots = {};
  for (const name of Object.keys(manifest.files)) {
    const gltf = glbJson(path.join(dir, `${name}.glb`));
    roots[name] = new Set(gltf.scenes[gltf.scene ?? 0].nodes.map((i) => gltf.nodes[i].name));
  }
  for (const [name, a] of Object.entries(manifest.assets)) assert.ok(roots[a.file].has(name), `${name} is a root of ${a.file}.glb`);
  const total = Object.values(manifest.assets).reduce((s, a) => s + a.triangles, 0);
  assert.equal(total, manifest.totalTriangles);
  assert.ok(total <= 260_000, `${total} triangles`);
  const mb = Object.values(manifest.bytes).reduce((s, b) => s + b, 0) / 1e6;
  assert.ok(mb < 8, `${mb.toFixed(1)} MB of models`);
});

test('glow materials are named for the client to render unlit', () => {
  const gltf = glbJson(path.join(dir, 'city.glb'));
  const glows = gltf.materials.filter((m) => m.name.startsWith('glow_'));
  assert.ok(glows.length >= 4);
  for (const m of glows) assert.ok(m.emissiveFactor?.some((v) => v > 0), `${m.name} has an emissive colour`);
});
