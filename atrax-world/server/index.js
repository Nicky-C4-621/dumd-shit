// Hollowmere server: serves the browser client, runs the authoritative world,
// and hosts Atrax's mind. Start with `npm start`, then open http://localhost:8787
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { loadConfig, ROOT } from './config.js';
import { World } from './world.js';
import { cleanName, RateLimiter } from './safety.js';
import { createPluginApi, loadPlugins } from './plugins.js';
import { MemoryStream } from './atrax/memory.js';
import { SelfModel } from './atrax/selfmodel.js';
import { StudyLog } from './atrax/study.js';
import { Budget } from './atrax/budget.js';
import { BASE_TOOLS } from './atrax/tools.js';
import { buildPersona } from './atrax/persona.js';
import { ClaudeBrain, hasCredentials } from './atrax/brain-claude.js';
import { DormantBrain } from './atrax/brain-dormant.js';
import { Mind } from './atrax/mind.js';
import { Intentions } from './atrax/intentions.js';
import { Household } from './atrax/household.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

// Blender assets are requested as assets/x.glb?v=<content hash>, so a given URL
// never changes and can be cached for good; everything else under / is revalidated.
function cacheControl(prefix, rel, url) {
  if (prefix !== '/') return 'public, max-age=86400';
  if (rel.startsWith('assets/') && url.searchParams.has('v')) return 'public, max-age=31536000, immutable';
  return 'no-cache';
}

export async function startServer(overrides = {}) {
  const config = { ...loadConfig(), ...overrides };
  const content = JSON.parse(fs.readFileSync(path.join(config.contentDir, 'world.json'), 'utf8'));
  // The city (shops, Atrax's home) is its own content file and joins the landmarks.
  const cityFile = path.join(config.contentDir, 'city.json');
  const city = fs.existsSync(cityFile) ? JSON.parse(fs.readFileSync(cityFile, 'utf8')) : null;
  if (city) {
    content.district = city.district;
    for (const s of city.shops) {
      content.landmarks.push({
        id: s.id, name: s.name, type: 'shop', x: s.x, z: s.z, radius: s.radius, color: s.color,
        description: `${s.description} Kept by ${s.keeper}, ${s.keeperDescription}.`,
        lore: s.lore, details: s.details, keeper: s.keeper,
      });
    }
    const { spots, ...home } = city.home;
    content.landmarks.push(home);
  }
  const world = new World({ content, config, stateDir: config.dataDir });

  // Plugins first, so the tools they add are part of Atrax's (cached) tool list.
  const atraxTools = [];
  const pluginApi = createPluginApi({ world, config, atraxTools });
  const plugins = await loadPlugins(config.pluginsDir, pluginApi);

  const atraxDir = path.join(config.dataDir, 'atrax');
  const memory = new MemoryStream({ dir: atraxDir });
  const selfModel = new SelfModel({ dir: atraxDir });
  const intentions = new Intentions({ dir: atraxDir });
  const household = city ? new Household({ city, dir: atraxDir }) : null;
  const study = new StudyLog({ dir: path.join(config.dataDir, 'study') });
  const budget = new Budget({
    dailyUsd: config.atrax.dailyBudgetUsd,
    maxCallsPerMinute: config.atrax.maxCallsPerMinute,
    pricing: config.atrax.pricing,
    dir: atraxDir,
  });

  let brain = null;
  if (config.atrax.brain === 'claude') {
    if (overrides.anthropicClient || (await hasCredentials())) {
      brain = new ClaudeBrain({
        client: overrides.anthropicClient || null,
        config: config.atrax,
        persona: buildPersona(content),
        tools: [...BASE_TOOLS, ...atraxTools.map((t) => t.definition)],
      });
    } else {
      console.warn(
        '[atrax] No Anthropic credentials found: Atrax starts DORMANT (scripted). Run `ant auth login` or set ANTHROPIC_API_KEY, then restart.',
      );
    }
  }
  const mind = new Mind({
    world,
    config,
    memory,
    selfModel,
    intentions,
    household,
    study,
    budget,
    brain,
    dormant: new DormantBrain(),
    extraTools: atraxTools,
  });
  world.atrax.brain = mind.activeBrainKind;
  if (household) {
    const lm = world.landmarks.find((l) => l.id === city.home.id);
    if (lm) lm.name = household.homeName;
  }
  if (memory.records.length === 0) {
    memory.add({
      kind: 'self',
      text: 'I wake in my armour before the Cathedral of the Severed Signal. This is the first thing I remember.',
      importance: 8,
    });
  }

  // ---------------- HTTP: static client + vendored three.js ----------------
  const staticRoots = [
    ['/vendor/three/', path.join(ROOT, 'node_modules', 'three')],
    ['/', config.clientDir],
  ];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, players: world.players.size, brain: mind.activeBrainKind }));
      return;
    }
    for (const [prefix, dir] of staticRoots) {
      if (!url.pathname.startsWith(prefix)) continue;
      let rel = decodeURIComponent(url.pathname.slice(prefix.length));
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(dir, rel);
      if (!file.startsWith(path.resolve(dir) + path.sep)) break; // path traversal
      if (prefix === '/vendor/three/' && !/^(build|examples\/jsm)\//.test(rel)) break;
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404, { 'content-type': 'text/plain' });
          res.end('Not found');
          return;
        }
        res.writeHead(200, {
          'content-type': MIME[path.extname(file)] || 'application/octet-stream',
          'x-content-type-options': 'nosniff',
          'cache-control': cacheControl(prefix, rel, url),
        });
        res.end(data);
      });
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });

  // ---------------- WebSocket: the live world ----------------
  const wss = new WebSocketServer({ server, maxPayload: 4096 });
  const sockets = new Map(); // playerId -> { ws, observer }
  const send = (ws, msg) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };
  world.broadcast = (msg, exceptId) => {
    const data = JSON.stringify(msg);
    for (const [id, s] of sockets) if (id !== exceptId && s.ws.readyState === 1) s.ws.send(data);
  };
  world.sendTo = (id, msg) => {
    const s = sockets.get(id);
    if (s) send(s.ws, msg);
  };
  mind.onUpdate((msg) => {
    for (const s of sockets.values()) if (s.observer) send(s.ws, msg);
  });

  const chatLimiter = new RateLimiter(config.chat.burst, config.chat.windowMs);
  const joinLimiter = new RateLimiter(6, 60_000);

  wss.on('connection', (ws, req) => {
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '?';
    let player = null;

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg.t !== 'string') return;

      if (!player) {
        if (msg.t !== 'hello') return;
        if (!joinLimiter.allow(ip)) return send(ws, { t: 'error', message: 'Too many joins. Wait a minute.' });
        if (world.players.size >= config.maxPlayers) return send(ws, { t: 'error', message: 'Hollowmere is full tonight.' });
        if (msg.consent !== true) return send(ws, { t: 'error', message: 'Please accept the notice to enter.' });
        const name = cleanName(msg.name);
        if (!name) return send(ws, { t: 'error', message: 'Choose a name of 2-20 letters (not "Atrax").' });
        if (world.findPlayerByName(name)?.name.toLowerCase() === name.toLowerCase())
          return send(ws, { t: 'error', message: 'Someone with that name already walks Hollowmere.' });
        const observer = !config.observerKey || msg.observerKey === config.observerKey;
        player = world.addPlayer(name);
        sockets.set(player.id, { ws, observer });
        send(ws, world.welcomeFor(player, {
          observer,
          plugins,
          home: household?.publicHome() ?? null,
          shops: city?.shops.map(({ id, name, keeper, keeperDescription, wares, x, z }) => ({ id, name, keeper, keeperDescription, wares, x, z })) ?? [],
          currency: city?.economy.currency,
        }));
        if (observer) send(ws, mind.state());
        return;
      }

      switch (msg.t) {
        case 'move':
          world.movePlayer(player.id, Number(msg.x), Number(msg.z), Number(msg.rot));
          break;
        case 'chat':
          if (!chatLimiter.allow(player.id)) {
            send(ws, { t: 'error', message: 'Slow down: the rain swallows your words.' });
            break;
          }
          if (!world.playerSays(player.id, msg.text) && typeof msg.text === 'string' && msg.text.trim()) {
            mind.addStrike(player.name);
          }
          break;
        case 'observe':
          if (sockets.get(player.id)?.observer) send(ws, mind.state());
          break;
        default:
          break;
      }
    });

    ws.on('close', () => {
      if (player) {
        sockets.delete(player.id);
        chatLimiter.forget(player.id);
        world.removePlayer(player.id);
      }
    });
  });

  // ---------------- game loop ----------------
  let last = Date.now();
  const loop = setInterval(() => {
    const t = Date.now();
    world.tick((t - last) / 1000);
    last = t;
    if (sockets.size) world.broadcast(world.snapshot());
  }, 1000 / config.tickHz);

  await new Promise((resolve) => server.listen(config.port, config.host, resolve));
  const port = server.address().port;
  console.log(`\n  Hollowmere is open: http://localhost:${port}`);
  console.log(`  Atrax's mind: ${mind.activeBrainKind}${brain ? ` (${config.atrax.model})` : ''}`);
  console.log(`  Plugins: ${plugins.join(', ') || 'none'}`);
  console.log(`  Data: ${config.dataDir}${config.observerKey ? '' : '  (Mind Observatory open to all: set OBSERVER_KEY before going public)'}\n`);

  const stop = async () => {
    clearInterval(loop);
    pluginApi.stop();
    memory.flushMeta();
    for (const s of sockets.values()) s.ws.terminate();
    wss.close();
    await new Promise((r) => server.close(r));
  };
  return { server, port, world, mind, memory, selfModel, intentions, household, study, budget, stop };
}

// Run directly: `node server/index.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await startServer();
  const shutdown = async () => {
    await app.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
