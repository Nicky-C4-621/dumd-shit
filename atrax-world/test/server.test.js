// The HTTP and WebSocket surface a browser sees.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startTestServer } from './helpers.js';

function connect(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    inbox.push(msg);
    for (const w of [...waiters]) if (w.match(msg)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(msg);
    }
  });
  const next = (match, ms = 3000) => {
    const found = inbox.find(match);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for a message')), ms);
      waiters.push({ match, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  };
  return { ws, inbox, next, open: new Promise((r) => ws.once('open', r)), send: (m) => ws.send(JSON.stringify(m)) };
}

test('joining requires consent and a real name; then the world is sent', async (t) => {
  const app = await startTestServer();
  t.after(() => app.stop());
  const c = connect(app.port);
  t.after(() => c.ws.close());
  await c.open;

  c.send({ t: 'hello', name: 'Vesper', consent: false });
  assert.match((await c.next((m) => m.t === 'error')).message, /accept the notice/);
  c.inbox.length = 0;
  c.send({ t: 'hello', name: 'Atrax', consent: true });
  assert.match((await c.next((m) => m.t === 'error')).message, /not "Atrax"/);

  c.send({ t: 'hello', name: 'Vesper', consent: true });
  const welcome = await c.next((m) => m.t === 'welcome');
  assert.equal(welcome.you.name, 'Vesper');
  assert.ok(welcome.world.landmarks.some((l) => l.type === 'cathedral'));
  assert.ok(welcome.world.landmarks.some((l) => l.type === 'shop'));
  assert.ok(welcome.world.ground.roads.length > 0 && welcome.world.ground.paved.length > 0, 'the street plan reaches the client');
  assert.equal(welcome.atrax.brain, 'dormant');
  assert.ok(welcome.home && Array.isArray(welcome.home.spots));
  assert.ok(welcome.shops.length >= 6);
  assert.ok(!('details' in welcome.world.landmarks[0]), 'private details stay on the server');
});

test('chat is broadcast to everyone, and a second visitor cannot take a used name', async (t) => {
  const app = await startTestServer();
  t.after(() => app.stop());
  const a = connect(app.port);
  const b = connect(app.port);
  t.after(() => (a.ws.close(), b.ws.close()));
  await Promise.all([a.open, b.open]);
  a.send({ t: 'hello', name: 'Vesper', consent: true });
  await a.next((m) => m.t === 'welcome');
  b.send({ t: 'hello', name: 'vesper', consent: true });
  assert.match((await b.next((m) => m.t === 'error')).message, /already walks/);
  b.send({ t: 'hello', name: 'Quill', consent: true });
  await b.next((m) => m.t === 'welcome');
  await a.next((m) => m.t === 'join' && m.player.name === 'Quill');

  a.send({ t: 'chat', text: 'Is the well still whispering?' });
  const heard = await b.next((m) => m.t === 'chat' && m.name === 'Vesper');
  assert.equal(heard.text, 'Is the well still whispering?');
});

test('static files are served with the right types, and nothing outside the client', async (t) => {
  const app = await startTestServer();
  t.after(() => app.stop());
  const base = `http://127.0.0.1:${app.port}`;
  const get = (p) => fetch(base + p);

  const index = await get('/');
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /text\/html/);
  assert.equal(index.headers.get('cache-control'), 'no-cache');

  const manifest = await get('/assets/manifest.json');
  assert.equal(manifest.status, 200);
  const { files } = await manifest.json();
  const glb = await get('/' + files.city);
  assert.equal(glb.status, 200);
  assert.equal(glb.headers.get('content-type'), 'model/gltf-binary');
  assert.match(glb.headers.get('cache-control'), /immutable/, 'hashed asset URLs are cached for good');

  const three = await get('/vendor/three/build/three.module.js');
  assert.equal(three.status, 200);
  assert.equal((await get('/vendor/three/package.json')).status, 404, 'only build/ and examples/jsm/ of three');
  assert.equal((await get('/%2e%2e/server/config.js')).status, 404);
  assert.equal((await get('/..%2fpackage.json')).status, 404);

  const health = await (await get('/healthz')).json();
  assert.equal(health.ok, true);
});
