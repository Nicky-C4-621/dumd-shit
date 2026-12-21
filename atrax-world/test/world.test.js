import test from 'node:test';
import assert from 'node:assert/strict';
import { World, bearing } from '../server/world.js';
import { loadConfig } from '../server/config.js';
import { clock, readContent, tmpDir } from './helpers.js';

function makeWorld(opts = {}) {
  const now = opts.now || clock();
  const world = new World({ content: readContent('world.json'), config: loadConfig({}), now, rng: () => 0.5, ...opts });
  const sent = [];
  world.broadcast = (msg) => sent.push(msg);
  return { world, now, sent };
}

test('players join at the spawn, with distinct colours', () => {
  const { world } = makeWorld();
  const a = world.addPlayer('Vesper');
  const b = world.addPlayer('Quill');
  const s = world.content.spawn;
  assert.deepEqual([a.x, a.z], [s.x, s.z]);
  assert.notEqual(a.color, b.color);
  assert.equal(world.findPlayerByName('ves').id, a.id);
});

test('movement is speed-capped and kept inside the bounds', () => {
  const { world, now } = makeWorld();
  const p = world.addPlayer('Vesper');
  const x0 = p.x;
  now.advance(100); // 0.1 s: at most 7.5*0.1*1.6+0.5 = 1.7 m
  world.movePlayer(p.id, x0 + 50, p.z, 0);
  assert.ok(Math.abs(p.x - x0 - 1.7) < 1e-6, `moved ${p.x - x0}`);
  world.movePlayer(p.id, NaN, 0, 0);
  assert.ok(Number.isFinite(p.x), 'non-numbers are ignored');
  const b = world.content.bounds;
  p.x = b.maxX - 0.5;
  now.advance(1000);
  world.movePlayer(p.id, b.maxX + 20, p.z, 0);
  assert.equal(p.x, b.maxX);
});

test('speech is cleaned, broadcast, and reaches Atrax as an event', () => {
  const { world, sent } = makeWorld();
  const p = world.addPlayer('Vesper');
  const heard = [];
  world.events.on('speech', (s) => heard.push(s));
  const line = world.playerSays(p.id, '  Atrax,\u0000 are you   awake? ');
  assert.equal(line.text, 'Atrax, are you awake?');
  assert.equal(sent.at(-1).t, 'chat');
  assert.equal(heard[0].mentionsAtrax, true);
  assert.equal(world.playerSays(p.id, 'kys'), null, 'blocked speech goes nowhere');
});

test('Atrax walks to a named landmark and announces its arrival', () => {
  const { world } = makeWorld();
  const well = world.landmarks.find((l) => l.id === 'plague_well');
  assert.equal(world.atraxMoveTo('whispering well').label, well.name, 'by part of its name');
  const dest = world.atraxMoveTo('plague_well'); // or by id
  assert.equal(dest.label, well.name);
  let arrived = null;
  world.events.on('atraxArrived', (d) => (arrived = d));
  for (let i = 0; i < 400 && !arrived; i++) world.tick(0.1);
  assert.ok(arrived, 'arrived');
  assert.ok(Math.hypot(world.atrax.x - dest.x, world.atrax.z - dest.z) <= 0.61);
  assert.equal(world.atraxMoveTo('nowhere at all'), null);
});

test('Atrax can follow a visitor by name and stops at a polite distance', () => {
  const { world } = makeWorld();
  const p = world.addPlayer('Quill');
  p.x = world.atrax.x + 20;
  p.z = world.atrax.z;
  world.atraxMoveTo('Quill');
  for (let i = 0; i < 100; i++) world.tick(0.1);
  const d = Math.hypot(p.x - world.atrax.x, p.z - world.atrax.z);
  assert.ok(d > 3 && d < 3.5, `stopped ${d.toFixed(2)} m away`);
});

test('inscriptions persist, refuse empty words, and cannot crowd one spot', () => {
  const stateDir = tmpDir();
  const { world } = makeWorld({ stateDir });
  assert.equal(world.addInscription('   ', 0, 0).ok, false);
  for (let i = 0; i < 3; i++) assert.equal(world.addInscription(`mark ${i}`, 10, 10).ok, true);
  assert.equal(world.addInscription('one too many', 10.5, 10).ok, false);
  const again = makeWorld({ stateDir }).world;
  assert.deepEqual(again.inscriptions.map((i) => i.text), ['mark 0', 'mark 1', 'mark 2']);
});

test('bearing uses -z as north', () => {
  const o = { x: 0, z: 0 };
  assert.equal(bearing(o, { x: 0, z: -10 }), 'north');
  assert.equal(bearing(o, { x: 10, z: 0 }), 'east');
  assert.equal(bearing(o, { x: -7, z: 7 }), 'south-west');
});
