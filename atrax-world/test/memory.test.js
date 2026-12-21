import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStream, tokenize } from '../server/atrax/memory.js';
import { clock, tmpDir } from './helpers.js';

test('tokenize lowercases, drops stopwords and stems plain suffixes', () => {
  assert.deepEqual(tokenize('The Drowned Bell rang at the Well!'), ['drown', 'bell', 'rang', 'well']);
  assert.deepEqual(tokenize('bells ringing'), ['bell', 'ring']);
  assert.deepEqual(tokenize('is'), [], 'short suffix-only words are not mangled into nothing useful');
});

test('retrieve ranks the relevant memory first among equals', () => {
  const now = clock();
  const m = new MemoryStream({ now });
  m.add({ text: 'Mara asked about the drowned bell rope in the Stacks.', importance: 3 });
  m.add({ text: 'The rain turned to grave-fog over the market.', importance: 3 });
  m.add({ text: 'I watched the lanterns flicker at the Lantern Market.', importance: 3 });
  const top = m.retrieve('drowned bell', 1);
  assert.equal(top.length, 1);
  assert.match(top[0].text, /drowned bell/);
});

test('important memories outrank trivial ones when relevance ties', () => {
  const now = clock();
  const m = new MemoryStream({ now });
  m.add({ text: 'A cat crossed the road.', importance: 1 });
  m.add({ text: 'I swore an oath at the Cathedral.', importance: 9 });
  const [first] = m.retrieve('nothing in common', 1);
  assert.match(first.text, /oath/);
});

test('importance accumulates until reflection, which resets it', () => {
  const m = new MemoryStream({ now: clock() });
  m.add({ text: 'one', importance: 4 });
  m.add({ text: 'two', importance: 6 });
  m.add({ kind: 'reflection', text: 'a reflection does not count', importance: 8 });
  assert.equal(m.importanceSinceReflection, 10);
  m.markReflected();
  assert.equal(m.importanceSinceReflection, 0);
});

test('memories persist across restarts', () => {
  const dir = tmpDir();
  const a = new MemoryStream({ dir, now: clock() });
  a.add({ text: 'Vesper gave me a name for the rain.', importance: 5, who: ['Vesper'] });
  a.add({ text: 'The Whispering Well answered.', importance: 4 });
  a.flushMeta();
  const b = new MemoryStream({ dir, now: clock() });
  assert.equal(b.records.length, 2);
  assert.deepEqual(b.records[0].who, ['Vesper']);
  assert.match(b.retrieve('rain name', 1)[0].text, /name for the rain/);
  assert.ok(b.add({ text: 'later' }).id > a.records[1].id, 'ids keep counting after a restart');
});

test('empty text is not remembered; importance is clamped to 1..10', () => {
  const m = new MemoryStream({ now: clock() });
  assert.equal(m.add({ text: '   ' }), null);
  assert.equal(m.add({ text: 'x', importance: 99 }).importance, 10);
  assert.equal(m.add({ text: 'y', importance: -3 }).importance, 1);
});
