// The authoritative world: who is where, what was said, and what Atrax's body
// is doing. Transport-agnostic: index.js wires it to WebSockets, tests drive
// it directly. Everything noteworthy is emitted on `world.events`, which is
// how Atrax's mind and plugins perceive the world.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { cleanText, defang, isBlocked } from './safety.js';

const PLAYER_SPEED = 7.5; // units per second
const PALETTE = ['#7df9ff', '#ff2a3d', '#9dff4f', '#c06bff', '#ff9b2a', '#3a7bff', '#f5f5f5', '#ff5ec8'];

export class World {
  constructor({ content, config, now = () => Date.now(), rng = Math.random, stateDir = null }) {
    this.content = content;
    this.config = config;
    this.now = now;
    this.rng = rng;
    this.events = new EventEmitter();
    this.events.setMaxListeners(100);
    this.players = new Map();
    this.nextPlayer = 1;
    this.landmarks = content.landmarks.map((l) => ({ ...l }));
    this.curiosities = (content.curiosities || []).map((c) => ({ ...c }));
    // Persistent changes to the world itself (survive restarts).
    this.stateDir = stateDir;
    this.inscriptions = [];
    this.discovered = {};
    this._loadState();
    this.weather = content.weather[0];
    this.chatHistory = [];
    const home = content.atrax.start;
    this.atrax = {
      x: home.x,
      z: home.z,
      rot: 0,
      target: null, // { x, z, label, followId? }
      emote: 'stand_vigil',
      emoteAt: now(),
      status: 'idle', // idle | thinking | walking
      brain: 'dormant',
    };
    // Outbound messages; index.js replaces these with real sockets.
    this.broadcast = () => {};
    this.sendTo = () => {};
  }

  // ---------- players ----------
  addPlayer(name) {
    const id = `p${this.nextPlayer++}`;
    const s = this.content.spawn;
    const player = {
      id,
      name,
      x: s.x + (this.rng() - 0.5) * 8,
      z: s.z + (this.rng() - 0.5) * 6,
      rot: Math.PI,
      color: PALETTE[(this.nextPlayer - 2) % PALETTE.length],
      joinedAt: this.now(),
      lastMoveAt: this.now(),
    };
    this.players.set(id, player);
    this.broadcast({ t: 'join', player: this.publicPlayer(player) }, id);
    this.events.emit('playerJoin', player);
    return player;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.atrax.target?.followId === id) this.atrax.target = null;
    this.broadcast({ t: 'leave', id });
    this.events.emit('playerLeave', p);
  }

  publicPlayer(p) {
    return { id: p.id, name: p.name, x: round(p.x), z: round(p.z), rot: round(p.rot, 2), color: p.color };
  }

  findPlayerByName(name) {
    const n = String(name || '').trim().toLowerCase();
    if (!n) return null;
    for (const p of this.players.values()) if (p.name.toLowerCase() === n) return p;
    for (const p of this.players.values()) if (p.name.toLowerCase().startsWith(n)) return p;
    return null;
  }

  // Client-predicted movement, validated here: speed-capped and kept in bounds.
  movePlayer(id, x, z, rot) {
    const p = this.players.get(id);
    if (!p || ![x, z, rot].every(Number.isFinite)) return;
    const t = this.now();
    const dt = Math.min(1, Math.max(0.016, (t - p.lastMoveAt) / 1000));
    const maxStep = PLAYER_SPEED * dt * 1.6 + 0.5;
    let dx = x - p.x;
    let dz = z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > maxStep) {
      dx = (dx / d) * maxStep;
      dz = (dz / d) * maxStep;
    }
    const b = this.content.bounds;
    p.x = clamp(p.x + dx, b.minX, b.maxX);
    p.z = clamp(p.z + dz, b.minZ, b.maxZ);
    p.rot = rot;
    p.lastMoveAt = t;
  }

  // ---------- speech ----------
  playerSays(id, raw) {
    const p = this.players.get(id);
    if (!p) return null;
    const text = cleanText(raw, this.config.chat.maxLength);
    if (!text) return null;
    if (isBlocked(text)) {
      this.sendTo(id, { t: 'error', message: 'That message was blocked.' });
      return null;
    }
    const line = { t: 'chat', id: p.id, name: p.name, text, x: round(p.x), z: round(p.z), at: this.now() };
    this._remember(line);
    this.broadcast(line);
    const distToAtrax = Math.hypot(p.x - this.atrax.x, p.z - this.atrax.z);
    this.events.emit('speech', { player: p, text, distToAtrax, mentionsAtrax: /\batrax\b/i.test(text) });
    return line;
  }

  atraxSays(raw, to = '') {
    const text = cleanText(raw, 320);
    if (!text) return { ok: false, reason: 'empty' };
    if (isBlocked(text)) return { ok: false, reason: 'blocked by the world filter' };
    const line = { t: 'chat', id: 'atrax', name: 'Atrax', text, to: cleanText(to, 20), x: round(this.atrax.x), z: round(this.atrax.z), at: this.now(), atrax: true };
    this._remember(line);
    this.broadcast(line);
    this.events.emit('atraxSpoke', line);
    return { ok: true, line };
  }

  _remember(line) {
    this.chatHistory.push(line);
    if (this.chatHistory.length > 80) this.chatHistory.shift();
  }

  // ---------- Atrax's body ----------
  atraxEmote(kind) {
    this.atrax.emote = kind;
    this.atrax.emoteAt = this.now();
    this.broadcast({ t: 'emote', who: 'atrax', kind });
  }

  setAtraxStatus(status, brain) {
    this.atrax.status = status;
    if (brain) this.atrax.brain = brain;
    this.broadcast({ t: 'atrax_status', status, brain: this.atrax.brain });
  }

  resolveTarget(target) {
    const raw = String(target || '').trim();
    const key = raw.toLowerCase();
    if (!key) return null;
    if (key === 'home' || key === 'post' || key === 'vigil') {
      const h = this.content.atrax.start;
      return { x: h.x, z: h.z, label: 'your post before the Cathedral' };
    }
    const lm = this.landmarks.find((l) => l.id === key || l.name.toLowerCase() === key || l.name.toLowerCase().includes(key));
    if (lm) {
      // Stop at the edge of the place, on the side facing Atrax.
      const ang = Math.atan2(this.atrax.z - lm.z, this.atrax.x - lm.x);
      const r = Math.max(3, lm.radius * 0.6);
      return { x: lm.x + Math.cos(ang) * r, z: lm.z + Math.sin(ang) * r, label: lm.name, landmark: lm };
    }
    const p = this.findPlayerByName(raw);
    if (p) return { x: p.x, z: p.z, label: p.name, followId: p.id };
    return null;
  }

  atraxMoveTo(target) {
    const dest = this.resolveTarget(target);
    if (!dest) return null;
    this.atrax.target = dest;
    this.atrax.status = 'walking';
    return dest;
  }

  // ---------- persistent marks on the world ----------
  get stateFile() {
    return this.stateDir ? path.join(this.stateDir, 'world-state.json') : null;
  }

  _loadState() {
    if (!this.stateFile || !fs.existsSync(this.stateFile)) return;
    try {
      const s = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      this.inscriptions = s.inscriptions || [];
      this.discovered = s.discovered || {};
    } catch {
      /* corrupt state: start clean rather than crash */
    }
  }

  _saveState() {
    if (!this.stateFile) return;
    fs.mkdirSync(this.stateDir, { recursive: true });
    fs.writeFileSync(this.stateFile, JSON.stringify({ inscriptions: this.inscriptions, discovered: this.discovered }, null, 2));
  }

  addInscription(raw, x, z, author = 'Atrax') {
    const text = cleanText(raw, 200);
    if (!text) return { ok: false, reason: 'no words' };
    if (isBlocked(text)) return { ok: false, reason: 'the stone refuses those words' };
    const near = this.inscriptions.filter((i) => Math.hypot(i.x - x, i.z - z) < 2.5);
    if (near.length >= 3) return { ok: false, reason: 'this spot is already crowded with inscriptions; move a few paces' };
    const ins = { id: `i${this.now().toString(36)}${Math.floor(this.rng() * 1e4)}`, t: this.now(), x: round(x), z: round(z), text, author };
    this.inscriptions.push(ins);
    this._saveState();
    this.broadcast({ t: 'inscription', inscription: ins });
    return { ok: true, inscription: ins };
  }

  markDiscovered(id) {
    if (this.discovered[id]) return false;
    this.discovered[id] = this.now();
    this._saveState();
    return true;
  }

  // What can be noticed from (x, z): details of nearby landmarks, curiosities
  // within sight, inscriptions close by.
  surroundings(x, z) {
    const details = [];
    for (const l of this.landmarks) {
      const d = Math.hypot(l.x - x, l.z - z);
      if (d <= l.radius + 12 && l.details?.length) details.push({ place: l.name, items: l.details });
    }
    const curiosities = this.curiosities
      .map((c) => ({ c, d: Math.hypot(c.x - x, c.z - z) }))
      .filter(({ d }) => d <= 22)
      .sort((a, b) => a.d - b.d);
    const inscriptions = this.inscriptions
      .map((i) => ({ i, d: Math.hypot(i.x - x, i.z - z) }))
      .filter(({ d }) => d <= 12)
      .sort((a, b) => a.d - b.d)
      .slice(0, 6);
    return { details, curiosities, inscriptions };
  }

  // ---------- world events (plugins, weather) ----------
  worldEvent({ text, importance = 4, x = null, z = null, radius = null, fx = null }) {
    const ev = { t: 'event', text: defang(cleanText(text, 300)), fx, x, z, at: this.now() };
    this.broadcast(ev);
    this.events.emit('worldEvent', { ...ev, importance, radius });
    return ev;
  }

  setWeather(weather) {
    this.weather = weather;
    this.broadcast({ t: 'weather', weather });
    this.events.emit('weather', weather);
  }

  // ---------- simulation ----------
  tick(dt) {
    const a = this.atrax;
    if (a.target) {
      if (a.target.followId) {
        const p = this.players.get(a.target.followId);
        if (p) {
          a.target.x = p.x;
          a.target.z = p.z;
        }
      }
      const dx = a.target.x - a.x;
      const dz = a.target.z - a.z;
      const d = Math.hypot(dx, dz);
      const stopAt = a.target.followId ? 3.2 : 0.6;
      // (with a little slack: stepping to exactly stopAt can land a rounding error short)
      if (d <= stopAt + 1e-6) {
        const arrived = a.target;
        a.target = null;
        if (a.status === 'walking') a.status = 'idle';
        this.events.emit('atraxArrived', arrived);
      } else {
        const step = Math.min(d - stopAt, this.content.atrax.speed * dt);
        a.x += (dx / d) * step;
        a.z += (dz / d) * step;
        a.rot = Math.atan2(dx, dz);
      }
    }
    this.events.emit('tick', dt);
  }

  snapshot() {
    return {
      t: 'snapshot',
      players: [...this.players.values()].map((p) => [p.id, round(p.x), round(p.z), round(p.rot, 2)]),
      atrax: { x: round(this.atrax.x), z: round(this.atrax.z), rot: round(this.atrax.rot, 2), status: this.atrax.status },
    };
  }

  welcomeFor(player, extra = {}) {
    const c = this.content;
    return {
      t: 'welcome',
      id: player.id,
      world: {
        name: c.name,
        tagline: c.tagline,
        bounds: c.bounds,
        ground: c.ground,
        spawn: c.spawn,
        landmarks: this.landmarks.map(({ details, ...l }) => l),
        lamps: c.lamps,
        curiosities: this.curiosities.map(({ id, name, x, z }) => ({ id, name, x, z })),
        inscriptions: this.inscriptions,
      },
      you: this.publicPlayer(player),
      players: [...this.players.values()].map((p) => this.publicPlayer(p)),
      atrax: { x: round(this.atrax.x), z: round(this.atrax.z), rot: round(this.atrax.rot, 2), emote: this.atrax.emote, status: this.atrax.status, brain: this.atrax.brain },
      weather: this.weather,
      chat: this.chatHistory.slice(-20),
      ...extra,
    };
  }

  // ---------- spatial helpers ----------
  distance(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  nearestLandmark(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const l of this.landmarks) {
      const d = Math.hypot(l.x - x, l.z - z) - l.radius;
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    return { landmark: best, distance: Math.max(0, bestD) };
  }

  describePosition(x, z) {
    const { landmark, distance } = this.nearestLandmark(x, z);
    if (!landmark) return 'somewhere in Hollowmere';
    if (distance < 4) return `at ${landmark.name}`;
    return `${Math.round(distance)}m from ${landmark.name}`;
  }
}

export function bearing(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  // World axes: -z is north (toward the Cathedral), +x is east.
  const ang = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return dirs[Math.round(((ang + 360) % 360) / 45) % 8];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
