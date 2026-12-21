// The ground plan (content/world.json "ground") and client/layout.js, which
// every city builder consults before placing anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLayout, distToSegment } from '../client/layout.js';
import { readContent } from './helpers.js';

const world = readContent('world.json');
const city = readContent('city.json');
const layout = createLayout(world);

test('distance to a segment', () => {
  assert.equal(distToSegment(0, 5, -10, 0, 10, 0), 5);
  assert.equal(distToSegment(13, 4, -10, 0, 10, 0), 5); // past the end
});

test('the plan has roads and paved places, and they are well formed', () => {
  assert.ok(world.ground.roads.length >= 2);
  for (const r of world.ground.roads) {
    assert.ok(r.width > 0 && r.points.length >= 2, r.name);
    for (const [x, z] of r.points) assert.ok(Number.isFinite(x) && Number.isFinite(z), r.name);
  }
  for (const p of world.ground.paved) assert.ok(['rect', 'circle', 'ring'].includes(p.shape), p.name);
});

test('roads approach landmarks but do not run through them (the gate is the way in)', () => {
  for (const l of world.landmarks) {
    if (l.type === 'gate') continue;
    for (const r of world.ground.roads) {
      for (let i = 0; i < r.points.length - 1; i++) {
        const [ax, az] = r.points[i];
        const [bx, bz] = r.points[i + 1];
        const d = distToSegment(l.x, l.z, ax, az, bx, bz);
        assert.ok(d > l.radius * 0.5, `${r.name} runs through ${l.name} (${d.toFixed(1)} m from its centre)`);
      }
    }
  }
});

test('the Processional Way runs from the Ashen Gate to the Cathedral square', () => {
  const gate = world.landmarks.find((l) => l.type === 'gate');
  assert.ok(layout.onRoad(gate.x, gate.z));
  assert.ok(layout.onRoad(world.spawn.x, world.spawn.z));
  assert.ok(layout.onPaved(0, -33), 'the Cathedral square');
});

test('every shop fronts onto Lantern Street', () => {
  for (const s of city.shops) {
    const front = s.z < 36 ? s.z + 2 : s.z - 2; // shop fronts face the street at z = 36
    assert.ok(layout.onPaved(s.x, front) || layout.onRoad(s.x, front), `${s.id} front at z=${front}`);
  }
});

test('lamps stand beside the roads, never in them', () => {
  for (const p of world.lamps) {
    assert.ok(!layout.onRoad(p.x, p.z, 0.5), `lamp at ${p.x},${p.z} is in a road`);
    assert.ok(layout.onPaved(p.x, p.z) || layout.onRoad(p.x, p.z, 4), `lamp at ${p.x},${p.z} lights nothing`);
  }
});

test('isClear keeps things off roads, paving, landmarks and claimed ground, as asked', () => {
  const l = createLayout(world);
  assert.equal(l.isClear(0, 40, 1), false, 'the Processional Way');
  assert.equal(l.isClear(-20, 41.5, 1), false, 'Lantern Street pavement');
  assert.equal(l.isClear(-20, 41.5, 0.2, { paved: false }), true, 'paving allowed when asked');
  const cathedral = world.landmarks.find((x) => x.type === 'cathedral');
  assert.equal(l.isClear(cathedral.x, cathedral.z, 1), false);
  assert.equal(l.isClear(90, 90, 2), true, 'open ground in a corner');
  l.claim(90, 90, 5);
  assert.equal(l.isClear(92, 92, 2), false, 'claimed');
  assert.equal(l.inBounds(140, 0), false);
});
