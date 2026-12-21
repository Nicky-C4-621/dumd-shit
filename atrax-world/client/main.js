// Hollowmere client: renders the world, moves your traveller, and talks to the
// server. Atrax's mind lives on the server; this only shows its body and words.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildWorld, makeInscriptionStone, makeItemProp, placeHomeItem } from './scene.js';
import { loadAssets } from './assets.js';
import { createKnight, createTraveller } from './atrax-model.js';
import { createFx } from './fx.js';
import { Ambience } from './audio.js';
import { Observatory } from './observatory.js';

const $ = (id) => document.getElementById(id);
const audio = new Ambience();
let ws = null;
let me = null;
let world = null;
let shops = [];
let currency = 'coins';
const others = new Map(); // id -> { model, label, target, name, color }
let atrax = null; // { model, label, bubble, target }
let built = null;
let fx = null;
const keys = new Set();
const send = (msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
const observatory = new Observatory(send);

// ---------------------------------------------------------------- renderer
const container = $('scene');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.info.autoReset = false; // the composer renders several passes; count them all per frame
container.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.setSize(window.innerWidth, window.innerHeight);
labels.domElement.style.position = 'fixed';
labels.domElement.style.inset = '0';
labels.domElement.style.pointerEvents = 'none';
container.appendChild(labels.domElement);

// The fog is the colour of the sky's horizon haze (blender/hmkit/sky.py
// HAZE_SRGB), so the far towers melt into the sky rather than into black.
const HAZE = 0x1b1826;
const MOON_DIR = new THREE.Vector3(-0.55, 0.42, -0.72).normalize(); // where sky.py hangs the moon
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07070d);
scene.fog = new THREE.FogExp2(HAZE, 0.017);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(0, 8, 80);

const hemi = new THREE.HemisphereLight(0x3a4868, 0x07070b, 0.6);
const moon = new THREE.DirectionalLight(0x9db4ff, 0.5);
moon.position.copy(MOON_DIR).multiplyScalar(120);
scene.add(hemi, moon);
// A pale moon, mostly drowned in cloud (only until the painted sky arrives).
const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xc8d4ff, fog: false, transparent: true, opacity: 0.35 }));
moonDisc.position.copy(MOON_DIR).multiplyScalar(320);
moonDisc.lookAt(0, 0, 0);
scene.add(moonDisc);

// A dim, coloured environment for reflections: a black room with a few neon
// panels and an overcast sky, so plate and wet iron catch the city's light.
// With the Blender sky, the room is the sky itself, so wet stone mirrors the
// storm deck and the moon as well as the neon.
function neonEnvironment(sky = null) {
  const env = new THREE.Scene();
  if (sky) env.background = sky;
  else env.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x06070c, side: THREE.BackSide })));
  const panel = (color, strength, pos, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(0x7df9ff, 2.5, [-9, 2, 3], 4, 1.4);
  panel(0xff2a3d, 2.5, [8, 1.5, -5], 3, 1);
  panel(0xc06bff, 1.8, [3, 3, 9], 5, 1);
  panel(0xffb36b, 2.2, [-4, 0.5, -9], 2, 2);
  panel(0x9dff4f, 1.5, [9, 3, 6], 1.5, 3);
  if (!sky) panel(0x3a4868, 1.6, [0, 9.5, 0], 14, 14); // the low cloud
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  return tex;
}
scene.environment = neonEnvironment();
scene.environmentIntensity = 0.35;

// The Blender-rendered panorama (blender/hmkit/sky.py): storm deck, moon,
// and the dead megastructures beyond the walls.
function useSky(sky) {
  if (!sky) return;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.remove(moonDisc);
  const old = scene.environment;
  scene.environment = neonEnvironment(sky);
  old?.dispose();
}

// The Blender models start loading now, while the visitor reads the gate.
// ?noassets builds the plainer primitive city instead (lighter, for weak machines).
const assetsReady = new URLSearchParams(location.search).has('noassets') ? Promise.resolve(null) : loadAssets();
let assets = null;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.95, 0.55, 0.12);
composer.addPass(bloom);
composer.addPass(new OutputPass());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  labels.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------- labels
function label(text, cls, y) {
  const div = document.createElement('div');
  div.className = cls;
  div.textContent = text;
  const obj = new CSS2DObject(div);
  obj.position.set(0, y, 0);
  return obj;
}

function showBubble(holder, text, isAtrax) {
  if (holder.bubble) holder.model.group.remove(holder.bubble);
  const b = label(text, `bubble${isAtrax ? ' atrax' : ''}`, isAtrax ? 3.8 : 2.6);
  holder.model.group.add(b);
  holder.bubble = b;
  const ms = Math.min(14000, 4000 + text.length * 60);
  clearTimeout(holder.bubbleTimer);
  holder.bubbleTimer = setTimeout(() => {
    b.element.style.opacity = '0';
    setTimeout(() => holder.model.group.remove(b), 900);
  }, ms);
}

// ---------------------------------------------------------------- chat log
function log(kind, name, text, extra = '') {
  const box = $('log');
  const line = document.createElement('div');
  line.className = `line ${kind} ${extra}`;
  if (name) {
    const n = document.createElement('span');
    n.className = 'name';
    n.textContent = `${name}: `;
    line.append(n);
  }
  const t = document.createElement('span');
  t.className = 'text';
  t.textContent = text;
  line.append(t);
  box.append(line);
  while (box.children.length > 120) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}

// ---------------------------------------------------------------- join
$('joinForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = $('joinForm').querySelector('button[type=submit]');
  if (button.disabled) return;
  $('joinError').textContent = '';
  if ($('sound').checked) audio.start();
  button.disabled = true;
  const wait = setTimeout(() => ($('joinError').textContent = 'The city is rising out of the fog…'), 250);
  assets = await assetsReady; // null if the models failed: the world is built from primitives instead
  clearTimeout(wait);
  $('joinError').textContent = '';
  button.disabled = false;
  connect($('name').value.trim(), $('observerKey').value);
});

function connect(name, observerKey) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);
  ws.onopen = () => send({ t: 'hello', name, consent: $('consent').checked, observerKey });
  ws.onmessage = (ev) => handle(JSON.parse(ev.data));
  ws.onclose = () => {
    if (me) log('system', '', 'The connection to Hollowmere was lost. Reload to return.');
    else $('joinError').textContent = $('joinError').textContent || 'Could not reach Hollowmere.';
  };
}

// ---------------------------------------------------------------- messages
function handle(msg) {
  switch (msg.t) {
    case 'error':
      if (!me) $('joinError').textContent = msg.message;
      else log('system', '', msg.message);
      break;
    case 'welcome':
      onWelcome(msg);
      break;
    case 'join':
      addOther(msg.player);
      log('system', '', `${msg.player.name} emerges from the fog at the Ashen Gate.`);
      updateCount();
      break;
    case 'leave': {
      const o = others.get(msg.id);
      if (o) {
        scene.remove(o.model.group);
        log('system', '', `${o.name} fades into the rain.`);
        others.delete(msg.id);
      }
      updateCount();
      break;
    }
    case 'snapshot':
      for (const [id, x, z, rot] of msg.players) {
        if (id === me?.id) continue;
        const o = others.get(id);
        if (o) o.target = { x, z, rot };
      }
      if (atrax) {
        atrax.target = msg.atrax;
        atrax.moving = msg.atrax.status === 'walking';
      }
      break;
    case 'chat': {
      const far = me && Math.hypot(msg.x - me.x, msg.z - me.z) > 45;
      if (msg.atrax) {
        log('atrax', 'Atrax', msg.text, far ? 'far' : '');
        if (atrax) showBubble(atrax, msg.text, true);
      } else {
        log('player', msg.name, msg.text, far ? 'far' : '');
        const holder = msg.id === me?.id ? meHolder : others.get(msg.id);
        if (holder) showBubble(holder, msg.text, false);
      }
      break;
    }
    case 'event':
      log('event', '', msg.text);
      if (msg.fx === 'bell') {
        fx?.ring(msg.x ?? 62, msg.z ?? 6, 0x3a7bff, 60);
        fx?.shake(0.25);
        audio.bell();
      } else if (msg.fx === 'lightning') {
        fx?.lightning();
        audio.thunder();
      } else if (msg.fx && msg.x !== null) {
        fx?.ring(msg.x, msg.z, msg.fx === 'flicker' ? 0xff9b2a : 0x7df9ff, 12);
      }
      break;
    case 'emote':
      if (msg.who === 'atrax' && atrax) atrax.model.setEmote(msg.kind, clock.getElapsed());
      break;
    case 'atrax_status':
      setAtraxStatus(msg.status, msg.brain);
      break;
    case 'weather':
      setWeather(msg.weather);
      break;
    case 'inscription':
      addInscription(msg.inscription);
      log('event', '', 'Somewhere, words are burned into stone.');
      break;
    case 'home':
      renderHome(msg.home);
      break;
    case 'mind':
      observatory.onMind(msg.entry);
      break;
    case 'self_model':
      observatory.onSelfModel(msg.sections);
      break;
    case 'mind_state':
      observatory.onState(msg);
      break;
    default:
      break;
  }
}

let meHolder = null;
function onWelcome(msg) {
  world = msg.world;
  shops = msg.shops || [];
  currency = msg.currency || currency;
  me = { ...msg.you, rot: Math.PI };
  $('join').hidden = true;
  $('hud').hidden = false;
  built = buildWorld(scene, world, assets);
  useSky(assets?.texture('sky'));
  fx = createFx(scene, camera, { hemi, moon, world });
  fx.onThunder = () => audio.thunder();
  setWeather(msg.weather);

  const model = createTraveller(msg.you.color, true, assets);
  meHolder = { model };
  model.group.add(label(me.name, 'nameplate', 2.05));
  scene.add(model.group);
  for (const p of msg.players) if (p.id !== me.id) addOther(p);

  const knight = createKnight(assets);
  knight.group.position.set(msg.atrax.x, 0, msg.atrax.z);
  knight.group.rotation.y = msg.atrax.rot;
  const plate = label('ATRAX', 'nameplate atrax', 3.25);
  knight.group.add(plate);
  const dots = label('· · ·', 'thinking-dots', 3.55);
  dots.visible = false;
  knight.group.add(dots);
  scene.add(knight.group);
  atrax = { model: knight, target: msg.atrax, dots };
  knight.setEmote(msg.atrax.emote || 'stand_vigil', 0);
  setAtraxStatus(msg.atrax.status, msg.atrax.brain);

  for (const ins of world.inscriptions || []) addInscription(ins);
  if (msg.home) renderHome(msg.home);
  for (const line of msg.chat || []) {
    if (line.atrax) log('atrax', 'Atrax', line.text, 'far');
    else log('player', line.name, line.text, 'far');
  }
  log('system', '', `You arrive in ${world.name}. ${world.tagline}`);
  log('system', '', 'Atrax keeps its vigil before the Cathedral to the north. Say its name and it will hear you from anywhere.');
  observatory.setAllowed(!!msg.observer);
  updateCount();
}

function addOther(p) {
  if (others.has(p.id) || p.id === me?.id) return;
  const model = createTraveller(p.color, false, assets);
  model.group.position.set(p.x, 0, p.z);
  model.group.add(label(p.name, 'nameplate', 2.05));
  scene.add(model.group);
  others.set(p.id, { model, name: p.name, target: { x: p.x, z: p.z, rot: p.rot } });
}

function updateCount() {
  $('count').textContent = `${others.size + 1} soul${others.size ? 's' : ''} in the rain`;
}

function setWeather(w) {
  $('weather').textContent = `☂ ${w}`;
  fx?.setWeather(w);
  audio.setRain(w === 'still, cold air' ? 0 : w === 'grave-fog' ? 0.2 : w === 'black drizzle' ? 0.5 : 1);
}

function setAtraxStatus(status, brain) {
  const el = $('atraxStatus');
  const dormant = brain !== 'claude';
  el.className = status === 'thinking' ? 'thinking' : dormant ? 'dormant' : '';
  el.textContent = dormant ? 'ATRAX · dormant (scripted)' : status === 'thinking' ? 'ATRAX · thinking…' : status === 'walking' ? 'ATRAX · walking' : 'ATRAX · watching';
  if (atrax) {
    atrax.model.setThinking(status === 'thinking');
    atrax.model.setDormant(dormant);
    atrax.dots.visible = status === 'thinking';
  }
}

const inscriptionStones = new Map();
function addInscription(ins) {
  if (inscriptionStones.has(ins.id)) return;
  const stone = makeInscriptionStone(ins);
  const text = label(`“${ins.text}” (${ins.author})`, 'bubble atrax', 2.1);
  text.visible = false;
  stone.add(text);
  scene.add(stone);
  inscriptionStones.set(ins.id, { stone, text, x: ins.x, z: ins.z });
}

let homeSign = null;
function renderHome(home) {
  const g = built?.homeGroup;
  if (!g) return;
  const props = g.getObjectByName('home_props');
  props.clear();
  for (const [spot, item] of Object.entries(home.placed || {})) {
    if (!item) continue;
    const prop = makeItemProp(item.category);
    if (placeHomeItem(g, prop, spot)) props.add(prop);
  }
  if (homeSign) g.remove(homeSign);
  homeSign = label(home.name, 'nameplate atrax', 9.2);
  g.add(homeSign);
}

// ---------------------------------------------------------------- input
const chatInput = $('chatInput');
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (text) send({ t: 'chat', text });
  chatInput.value = '';
  chatInput.blur();
});
window.addEventListener('keydown', (e) => {
  if (!me) return;
  if (document.activeElement === chatInput) {
    if (e.key === 'Escape') chatInput.blur();
    return;
  }
  if (e.key === 'Enter') {
    chatInput.focus();
    e.preventDefault();
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'o') observatory.toggle();
  else if (k === 'm') audio.toggle();
  else if (k === 'e') showNearestShop();
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

let yaw = 0; // camera orbit around the traveller (0 = behind you, looking north into the city)
let pitch = 0.32;
let dist = 9;
let dragging = false;
renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointerup', () => (dragging = false));
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  yaw -= e.movementX * 0.005;
  pitch = Math.min(1.2, Math.max(0.05, pitch + e.movementY * 0.004));
});
renderer.domElement.addEventListener('wheel', (e) => {
  dist = Math.min(30, Math.max(4, dist + Math.sign(e.deltaY) * 1.2));
});

function showNearestShop() {
  if (!shops.length) return;
  let best = null;
  let bd = Infinity;
  for (const s of shops) {
    const d = Math.hypot(s.x - me.x, s.z - me.z);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  if (!best || bd > 12) {
    log('system', '', 'No shop close enough. The Ward of Lanterns lies west of the Ashen Gate.');
    return;
  }
  log('event', '', `${best.name}: ${best.keeper}, ${best.keeperDescription}, watches you browse.`);
  for (const w of best.wares) log('system', '', `· ${w.name}, ${w.price} ${currency}: ${w.description}`);
}

// ---------------------------------------------------------------- minimap
const mini = $('minimap').getContext('2d');
function drawMinimap() {
  if (!world) return;
  const W = 180;
  const scale = W / 270;
  const toMap = (x, z) => [W / 2 + x * scale, W / 2 + z * scale];
  mini.clearRect(0, 0, W, W);
  mini.save();
  mini.beginPath();
  mini.arc(W / 2, W / 2, W / 2 - 1, 0, Math.PI * 2);
  mini.clip();
  mini.fillStyle = 'rgba(0,0,0,0.5)';
  mini.fillRect(0, 0, W, W);
  for (const l of world.landmarks) {
    const [x, y] = toMap(l.x, l.z);
    mini.fillStyle = l.color || '#7df9ff';
    mini.globalAlpha = 0.6;
    mini.beginPath();
    mini.arc(x, y, Math.max(2, Math.min(7, l.radius * scale * 0.7)), 0, Math.PI * 2);
    mini.fill();
  }
  mini.globalAlpha = 1;
  for (const o of others.values()) {
    const [x, y] = toMap(o.model.group.position.x, o.model.group.position.z);
    mini.fillStyle = '#d9d4c7';
    mini.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  if (atrax) {
    const [x, y] = toMap(atrax.model.group.position.x, atrax.model.group.position.z);
    mini.fillStyle = '#ff2a3d';
    mini.beginPath();
    mini.arc(x, y, 3.5, 0, Math.PI * 2);
    mini.fill();
  }
  const [mx, my] = toMap(me.x, me.z);
  mini.fillStyle = '#7df9ff';
  mini.beginPath();
  mini.arc(mx, my, 3, 0, Math.PI * 2);
  mini.fill();
  mini.restore();
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Timer();
clock.connect(document);
let lastSend = 0;
let lastSent = { x: 0, z: 0, rot: 0 };
const SPEED = 7.2;

function collide(x, z) {
  for (const c of built.colliders) {
    const dx = x - c.x;
    const dz = z - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + 0.45;
    if (d < min && d > 1e-6) {
      x = c.x + (dx / d) * min;
      z = c.z + (dz / d) * min;
    }
  }
  const b = world.bounds;
  return [Math.max(b.minX, Math.min(b.maxX, x)), Math.max(b.minZ, Math.min(b.maxZ, z))];
}

// How far the camera can sit behind the traveller, along (dx, dz), before it
// would enter a building's collider. Small colliders (lamp posts) are ignored.
function clearBehind(dx, dz) {
  let best = Infinity;
  for (const c of built.colliders) {
    if (c.r < 1) continue;
    const ox = me.x - c.x;
    const oz = me.z - c.z;
    const b = ox * dx + oz * dz;
    const cc = ox * ox + oz * oz - c.r * c.r;
    const disc = b * b - cc;
    if (cc < 0 || disc < 0) continue; // standing inside it, or the ray misses
    const hit = -b - Math.sqrt(disc);
    if (hit > 0 && hit < best) best = hit;
  }
  return Math.max(1.5, best - 0.5);
}

let debugView = null;
function frame() {
  requestAnimationFrame(frame);
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  if (me && built) {
    // movement relative to the camera
    let f = 0;
    let s = 0;
    if (keys.has('w') || keys.has('arrowup')) f += 1;
    if (keys.has('s') || keys.has('arrowdown')) f -= 1;
    if (keys.has('a') || keys.has('arrowleft')) s -= 1;
    if (keys.has('d') || keys.has('arrowright')) s += 1;
    const moving = f !== 0 || s !== 0;
    if (moving) {
      const len = Math.hypot(f, s);
      const fx_ = -Math.sin(yaw);
      const fz_ = -Math.cos(yaw);
      // forward = (fx_, fz_); right = (-fz_, fx_)
      const dx = ((fx_ * f - fz_ * s) / len) * SPEED * dt;
      const dz = ((fz_ * f + fx_ * s) / len) * SPEED * dt;
      [me.x, me.z] = collide(me.x + dx, me.z + dz);
      me.rot = Math.atan2(dx, dz);
    }
    const g = meHolder.model.group;
    g.position.set(me.x, 0, me.z);
    g.rotation.y += angleDelta(g.rotation.y, me.rot) * Math.min(1, dt * 10);
    meHolder.model.update(t, moving);
    if (t - lastSend > 0.08 && (Math.abs(me.x - lastSent.x) > 0.02 || Math.abs(me.z - lastSent.z) > 0.02 || Math.abs(me.rot - lastSent.rot) > 0.05)) {
      send({ t: 'move', x: me.x, z: me.z, rot: me.rot });
      lastSent = { x: me.x, z: me.z, rot: me.rot };
      lastSend = t;
    }

    // others: smooth toward the latest snapshot
    for (const o of others.values()) {
      const gp = o.model.group.position;
      const k = Math.min(1, dt * 10);
      const moved = Math.hypot(o.target.x - gp.x, o.target.z - gp.z) > 0.05;
      gp.x += (o.target.x - gp.x) * k;
      gp.z += (o.target.z - gp.z) * k;
      o.model.group.rotation.y += angleDelta(o.model.group.rotation.y, o.target.rot) * k;
      o.model.update(t, moved);
    }
    if (atrax) {
      const gp = atrax.model.group.position;
      const k = Math.min(1, dt * 6);
      gp.x += (atrax.target.x - gp.x) * k;
      gp.z += (atrax.target.z - gp.z) * k;
      atrax.model.group.rotation.y += angleDelta(atrax.model.group.rotation.y, atrax.target.rot) * k;
      atrax.model.update(t, dt, !!atrax.moving);
    }

    // camera follows, drawn in front of any building that would come between
    const target = new THREE.Vector3(me.x, 1.6, me.z);
    const d = Math.min(dist, clearBehind(Math.sin(yaw), Math.cos(yaw)) / Math.max(0.2, Math.cos(pitch)));
    const desired = new THREE.Vector3(me.x + Math.sin(yaw) * Math.cos(pitch) * d, 1.6 + Math.sin(pitch) * d, me.z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.position.lerp(desired, Math.min(1, dt * 8));
    camera.lookAt(target);
    if (debugView) {
      // ?debug only: a free camera for screenshots (hollowmere.look)
      camera.position.set(debugView.x, debugView.y, debugView.z);
      camera.rotation.set(debugView.pitch, debugView.yaw, 0, 'YXZ');
    }

    // inscriptions reveal their words when you are close
    for (const ins of inscriptionStones.values()) ins.text.visible = Math.hypot(ins.x - me.x, ins.z - me.z) < 6;

    built.update(t, dt);
    fx.update(t, dt);
    if (Math.floor(t * 10) % 3 === 0) drawMinimap();
  }
  renderer.info.reset();
  composer.render();
  labels.render(scene, camera);
}

function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Development aid for headless checks (?debug): read your position, aim the camera.
if (new URLSearchParams(location.search).has('debug')) {
  window.hollowmere = {
    get me() { return me && { x: me.x, z: me.z }; },
    get atrax() { return atrax && { x: atrax.target.x, z: atrax.target.z }; },
    aim(y, p = pitch) { yaw = y; pitch = p; },
    // A free camera at (x, y, z), turned by yaw and pitch (radians; yaw 0
    // looks toward -z, the Cathedral). look(null) gives the camera back.
    look(x, y, z, yaw = 0, pitch = 0) { debugView = x === null ? null : { x, y, z, yaw, pitch }; },
    // Local weather for inspection: 'still, cold air' is the clearest.
    weather(name) { fx?.setWeather(name); },
    get assets() { return !!assets; },
    // last frame's cost; the composer renders several passes, so calls include post-processing
    get stats() {
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
    },
  };
}

frame();
