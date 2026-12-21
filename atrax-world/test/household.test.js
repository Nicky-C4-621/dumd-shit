import test from 'node:test';
import assert from 'node:assert/strict';
import { Household } from '../server/atrax/household.js';
import { clock, readContent, tmpDir } from './helpers.js';

const city = readContent('city.json');

test('buying pays from the purse and refuses what Atrax cannot afford', () => {
  const hh = new Household({ city, now: clock() });
  const start = hh.coin;
  const { item } = hh.buy('clockmaker', 'rain_hourglass');
  assert.equal(hh.coin, start - item.price);
  assert.equal(item.category, 'clock');
  hh.coin = 1;
  assert.throws(() => hh.buy('scriptorium', 'order_codex'), /costs/);
  assert.throws(() => hh.buy('nowhere', 'x'), /no such shop/);
  assert.throws(() => hh.buy('clockmaker', 'unicorn'), /nothing like that/);
});

test('furnishing uses the home spots, moves items, and hands back what it displaces', () => {
  const hh = new Household({ city, now: clock() });
  const a = hh.buy('clockmaker', 'rain_hourglass').item;
  const b = hh.buy('clockmaker', 'brass_metronome').item;
  hh.place(String(a.uid), 'mantel');
  assert.equal(hh.placed.mantel, a.uid);
  hh.place('rain_hourglass', 'table'); // by id: moves it
  assert.equal(hh.placed.mantel, undefined);
  const { displaced } = hh.place(String(b.uid), 'table');
  assert.equal(displaced.uid, a.uid);
  assert.throws(() => hh.place(String(a.uid), 'ceiling'), /no such spot/);
  assert.throws(() => hh.place('99', 'wall'), /do not own/);
  assert.deepEqual(Object.keys(hh.publicHome().placed), ['table']);
});

test('the dawn stipend is paid once per day, for every day missed', () => {
  const now = clock();
  const hh = new Household({ city, now });
  const start = hh.coin;
  assert.equal(hh.collectStipend(), 0, 'nothing on the first day');
  now.advance(3 * 86_400_000);
  assert.equal(hh.collectStipend(), 3 * city.economy.dailyStipend);
  assert.equal(hh.collectStipend(), 0);
  assert.equal(hh.coin, start + 3 * city.economy.dailyStipend);
});

test('the household persists across restarts', () => {
  const dir = tmpDir();
  const a = new Household({ city, dir, now: clock() });
  const it = a.buy('scriptorium', 'blank_journal').item;
  a.place(String(it.uid), 'shelf');
  a.rename('The Quiet Belfry');
  const b = new Household({ city, dir, now: clock() });
  assert.equal(b.coin, a.coin);
  assert.equal(b.placed.shelf, it.uid);
  assert.equal(b.homeName, 'The Quiet Belfry');
});

test('every ware is in a category the client knows how to draw', () => {
  const known = new Set(['art', 'banner', 'bell', 'book', 'clock', 'furniture', 'lamp', 'plant', 'relic', 'vial']);
  for (const shop of city.shops) for (const w of shop.wares) assert.ok(known.has(w.category), `${shop.id}/${w.id}: ${w.category}`);
});
