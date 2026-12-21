// Street clutter: the small things that make the city lived-in and dead.
// ctx: { lib (AssetLibrary or null), layout, colliders, animated, lights }
// Runs after the ground, buildings, landmarks and curiosities are placed, so
// layout.isClear() knows what is already taken.
//
// Graveyards in the mud (around the Ossuary, along and behind the Cathedral,
// one out on the edge of the city), dead trees, rubble, oil drums, crates and
// cable against the buildings, bollards along the Processional Way, steam
// vents and burning drums at the corners, and dead grass over open ground.
// Every model is drawn instanced (blender/hmkit/clutter.py: one draw call per
// material per asset for all its copies), and the steam, embers and grave mist
// share one more. No lights: fire and candles glow through bloom.
// Without the Blender models (?noassets) there is no clutter at all.
import * as THREE from 'three';
import { mulberry32, instanceAsset } from './util.js';

const TAU = Math.PI * 2;

// Places that stay clear whatever the layout says: the Cathedral's door and
// steps, where Atrax keeps its vigil, the shop fronts along Lantern Street.
const KEEP_OUT = [
  { x: 0, z: -43, r: 8 },
  { x: 0, z: -30, r: 4 },
  { x: 0, z: 62, r: 6 },
];
const KEEP_OUT_RECTS = [
  { x0: -66, x1: -18, z0: 29.5, z1: 42.5 }, // Lantern Street's shop fronts
  { x0: -9, x1: 9, z0: -47, z1: -20 }, // the Processional Way's last stretch to the Cathedral door
];

// Where graveyards are wanted: a centre, the point the gate faces, a size
// (w along the gate side, d deep) and which sides are railed. Each tries
// nearby spots and smaller sizes until it fits the ground plan.
const GRAVEYARDS = [
  { x: -54, z: -84, face: [-54, -62], w: 14, d: 9, fence: 'all', tree: 'tree_dead_a' },
  { x: -77, z: -60, face: [-54, -62], w: 11, d: 8, fence: 'front', tree: 'tree_dead_b' },
  { x: -36, z: -70, face: [0, -64], w: 11, d: 8, fence: 'front', tree: 'tree_dead_c' },
  { x: 33, z: -72, face: [0, -64], w: 11, d: 8, fence: 'front', tree: 'tree_dead_c' },
  { x: 0, z: -95, face: [0, -60], w: 16, d: 9, fence: 'all', tree: 'tree_dead_a' },
  {
    anchors: [[-98, -30], [96, -36], [-94, 84], [94, 86], [-30, -112], [30, -112]],
    face: [0, 0], w: 12, d: 8, fence: 'all', broken: 0.25, tree: 'tree_dead_b',
  },
];

// Per-copy tints (multiplied with the vertex colours) so many copies of one
// model do not look stamped.
const STONE_TINTS = [[1, 1, 1], [0.86, 0.86, 0.88], [1.08, 1.06, 1.02], [0.82, 0.92, 0.8], [0.72, 0.72, 0.75]];
const PAINT_TINTS = [[0.35, 0.62, 0.58], [0.75, 0.25, 0.2], [0.3, 0.3, 0.32], [0.8, 0.6, 0.3], [0.5, 0.5, 0.52]];
const WOOD_TINTS = [[1, 1, 1], [0.8, 0.78, 0.75], [1.1, 1.02, 0.92], [0.75, 0.8, 0.82]];
const GRASS_TINTS = [[1, 1, 1], [0.85, 0.95, 0.7], [1.1, 0.98, 0.85], [0.72, 0.7, 0.66], [0.9, 0.85, 0.7]];

export function buildClutter(scene, world, ctx) {
  const { lib, layout, colliders, animated } = ctx;
  if (!lib) return null;
  const rand = mulberry32(303);
  const R = (a, b) => a + (b - a) * rand();
  const pick = (a) => a[Math.floor(rand() * a.length)];

  // Claims made before clutter: buildings and whatever else came first.
  const pre = layout.occupied.slice();
  const plots = []; // graveyards, kept clear of street clutter
  const inPlot = (x, z, pad = 0) => plots.some((p) => {
    const [lx, lz] = p.toLocal(x, z);
    return Math.abs(lx) < p.w / 2 + pad && Math.abs(lz) < p.d / 2 + pad;
  });
  const keptOut = (x, z, r) =>
    KEEP_OUT.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + r) ||
    KEEP_OUT_RECTS.some((b) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
  const free = (x, z, r, opts) => layout.inBounds(x, z, 2 + r) && !keptOut(x, z, r) && layout.isClear(x, z, r, opts);
  const hitsCollider = (x, z, r) => colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + r);
  // Just outside something that was claimed before clutter: against a wall.
  const besideBuilding = (x, z, r, reach = 2.2) =>
    pre.some((o) => {
      const d = Math.hypot(x - o.x, z - o.z) - o.r;
      return d >= r && d < r + reach;
    });

  // ---------- placing copies ----------
  const copies = new Map(); // asset -> [{ m, tint }]
  const _e = new THREE.Euler();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const put = (name, x, z, yaw = 0, { y = 0, tiltX = 0, tiltZ = 0, s = 1, sy = s, tint = null, claim = 0, collide = 0 } = {}) => {
    if (!lib.has(name)) return false;
    _e.set(tiltX, yaw, tiltZ, 'YXZ');
    const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(s, sy, s));
    if (!copies.has(name)) copies.set(name, []);
    copies.get(name).push({ m, tint });
    if (claim) layout.claim(x, z, claim);
    if (collide) colliders.push({ x, z, r: collide });
    return true;
  };
  const lean = (a) => [R(-a, a), R(-a, a)];
  const tint = (list, jitter = 0.06) => {
    const t = pick(list);
    const k = 1 + R(-jitter, jitter);
    return [t[0] * k, t[1] * k, t[2] * k];
  };

  const particles = []; // { x, y, z, kind: 0 steam | 1 ember | 2 mist, ... }
  const mistAt = (x, z, n, spread) => {
    for (let i = 0; i < n; i++) {
      particles.push({ x: x + R(-spread, spread), y: R(0.5, 0.9), z: z + R(-spread, spread), kind: 2, phase: rand(), period: 1, size: R(4, 6), rise: 0, drift: R(1.5, 3) });
    }
  };
  const candleSpots = [];

  // ---------- graveyards ----------
  function makePlot(cx, cz, w, d, yaw) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return {
      cx, cz, w, d, yaw,
      toWorld: (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c],
      toLocal: (x, z) => {
        const dx = x - cx;
        const dz = z - cz;
        return [dx * c - dz * s, dx * s + dz * c];
      },
    };
  }
  // Never on a road, paving, a landmark or another plot; better clear of
  // anything already claimed (each grave and rail is checked again when placed).
  const hardBlocked = (x, z, r) =>
    !layout.inBounds(x, z, 2 + r) || keptOut(x, z, r) || layout.onRoad(x, z, r) || layout.onPaved(x, z, r) ||
    layout.nearLandmark(x, z, r) || layout.nearCuriosity(x, z, r) || inPlot(x, z, 1.5);
  function plotScore(p) {
    let ok = 0;
    let n = 0;
    for (let lx = -p.w / 2; lx <= p.w / 2 + 0.01; lx += 1.5) {
      for (let lz = -p.d / 2; lz <= p.d / 2 + 0.01; lz += 1.5) {
        const [x, z] = p.toWorld(lx, lz);
        if (hardBlocked(x, z, 0.9)) return 0;
        n++;
        if (!layout.nearOccupied(x, z, 0.6) && !hitsCollider(x, z, 0.4)) ok++;
      }
    }
    const [gx, gz] = p.toWorld(0, p.d / 2 + 2); // the gate opens onto free ground
    return free(gx, gz, 1, { paved: false }) ? ok / n : 0;
  }
  function findPlot(spec) {
    let best = null;
    for (const [ax, az] of spec.anchors || [[spec.x, spec.z]]) {
      for (const k of [1, 0.8, 0.62]) {
        for (const dist of [0, 3, 6, 9]) {
          for (let a = 0; a < (dist ? 8 : 1); a++) {
            const cx = ax + Math.cos((a * TAU) / 8) * dist;
            const cz = az + Math.sin((a * TAU) / 8) * dist;
            const yaw = Math.atan2(spec.face[0] - cx, spec.face[1] - cz);
            const p = makePlot(cx, cz, Math.round(spec.w * k), Math.round(spec.d * k), yaw);
            p.score = plotScore(p);
            if (p.score > 0.97) return p;
            const value = p.score * k; // a big plot with a few gaps beats a small clean one
            if (p.score >= 0.65 && (!best || value > best.value)) best = Object.assign(p, { value });
          }
        }
      }
      if (best) return best;
    }
    return best;
  }
  function rail(p, ax, az, bx, bz, broken) {
    // posts at both ends, 2 m runs of railing between
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 2));
    const [wx0, wz0] = p.toWorld(ax, az);
    const [wx1, wz1] = p.toWorld(bx, bz);
    const yaw = Math.atan2(wz0 - wz1, wx1 - wx0); // the segment's +x along the run
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = wx0 + (wx1 - wx0) * t;
      const z = wz0 + (wz1 - wz0) * t;
      if (rand() < broken || !free(x, z, 0.3, { paved: false })) continue; // fallen, carried off, or a wall in the way
      const sag = rand() < broken * 1.5 ? R(-0.18, 0.18) : R(-0.03, 0.03);
      put('fence_iron', x, z, yaw + (rand() < 0.5 ? Math.PI : 0), { tiltX: sag, s: len / n / 2, sy: R(0.95, 1.05), claim: 0.6 });
      for (const f of [-0.33, 0, 0.33]) colliders.push({ x: x + (wx1 - wx0) * f / n, z: z + (wz1 - wz0) * f / n, r: 0.3 });
    }
  }
  function post(p, lx, lz) {
    const [x, z] = p.toWorld(lx, lz);
    if (!free(x, z, 0.3, { paved: false })) return;
    put('fence_post', x, z, p.yaw + R(-0.05, 0.05), { tiltX: R(-0.03, 0.03), tiltZ: R(-0.03, 0.03), tint: tint(STONE_TINTS), claim: 0.5, collide: 0.3 });
  }
  function buildGraveyard(spec) {
    const p = findPlot(spec);
    if (!p) return;
    plots.push(p);
    const { w, d } = p;
    const hw = w / 2;
    const hd = d / 2;
    const gate = 1.3; // half-width of the gate
    const broken = spec.broken ?? 0.1;
    // railings and posts
    post(p, -hw, hd);
    post(p, hw, hd);
    post(p, -gate, hd);
    post(p, gate, hd);
    rail(p, -hw, hd, -gate, hd, broken);
    rail(p, gate, hd, hw, hd, broken);
    if (spec.fence === 'all') {
      post(p, -hw, -hd);
      post(p, hw, -hd);
      rail(p, -hw, -hd, -hw, hd, broken);
      rail(p, hw, -hd, hw, hd, broken);
      rail(p, -hw, -hd, hw, -hd, broken);
    } else {
      // the rest marked only by a stone at each back corner
      post(p, -hw, -hd);
      post(p, hw, -hd);
    }
    // graves in loose rows facing the gate, an aisle up the middle
    const treeCorner = rand() < 0.5 ? -1 : 1;
    for (let lz = -hd + 0.9; lz + 1.9 < hd - 0.35; lz += 2.9) {
      for (let lx = -hw + 0.9; lx <= hw - 0.9; lx += 1.55) {
        if (Math.abs(lx) < 1.1) continue; // the aisle
        if (rand() < 0.18) continue; // lost, or never filled
        if (Math.abs(lx - treeCorner * (hw - 1.4)) < 1.6 && lz < -hd + 2.5) continue; // the tree's place
        const gx = lx + R(-0.15, 0.15);
        const gz = lz + R(-0.2, 0.2);
        const [x, z] = p.toWorld(gx, gz);
        if (!free(x, z, 0.5)) continue;
        const r = rand();
        const kind = r < 0.12 ? 'grave_obelisk' : r < 0.5 ? 'grave_cross' : 'grave_slab';
        const [tx, tz] = lean(kind === 'grave_obelisk' ? 0.05 : 0.12);
        const yaw = p.yaw + R(-0.12, 0.12) + (rand() < 0.04 ? Math.PI : 0);
        put(kind, x, z, yaw, { tiltX: tx, tiltZ: tz, s: R(0.85, 1.12), tint: tint(STONE_TINTS), claim: 0.55, collide: kind === 'grave_obelisk' ? 0.45 : 0.3 });
        if (rand() < 0.16) {
          const [cx, cz] = p.toWorld(gx + (rand() < 0.5 ? -0.42 : 0.42), gz + 0.35);
          put('candles', cx, cz, R(0, TAU), { s: R(0.8, 1.15) });
        }
      }
    }
    // a dead tree in a back corner, candles at its foot
    const [tx, tz] = p.toWorld(treeCorner * (hw - 1.4), -hd + 1.2);
    const ts = R(0.95, 1.2);
    if (free(tx, tz, 0.8)) {
      put(spec.tree, tx, tz, R(0, TAU), { s: ts, tint: tint(WOOD_TINTS, 0.08), claim: 1.0, collide: 0.35 * ts });
      const a = R(0, TAU);
      candleSpots.push([tx + Math.cos(a) * 1.1, tz + Math.sin(a) * 1.1]);
    }
    mistAt(p.cx, p.cz, 3, Math.min(hw, hd));
  }
  for (const spec of GRAVEYARDS) buildGraveyard(spec);

  // ---------- dead trees in the open mud ----------
  const trees = [];
  for (let i = 0, placed = 0; i < 500 && placed < 8; i++) {
    const x = R(-120, 120);
    const z = R(-120, 120);
    if (!free(x, z, 2.2) || inPlot(x, z, 3) || trees.some((t) => Math.hypot(x - t[0], z - t[1]) < 25)) continue;
    const s = R(0.85, 1.3);
    put(pick(['tree_dead_a', 'tree_dead_b', 'tree_dead_c', 'tree_dead_b']), x, z, R(0, TAU), { s, tint: tint(WOOD_TINTS, 0.08), claim: 1.2, collide: 0.35 * s });
    trees.push([x, z]);
    placed++;
  }

  // ---------- fallen columns around the Cathedral square ----------
  for (let i = 0, placed = 0; i < 80 && placed < 3; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * R(27, 36);
    const z = R(-46, -18);
    if (!free(x, z, 2.2, { paved: false }) || inPlot(x, z, 1)) continue;
    put('column_fallen', x, z, R(0, TAU), { tint: tint(STONE_TINTS), claim: 2.2, collide: 0.9 });
    placed++;
  }

  // ---------- street life against the buildings ----------
  const drumPile = (x, z, n, burning = false) => {
    if (burning) put('drum_burning', x, z, R(0, TAU), { tint: tint(PAINT_TINTS, 0.1), claim: 0.6, collide: 0.35 });
    for (let k = burning ? 1 : 0; k < n; k++) {
      const a = R(0, TAU);
      const dx = k ? Math.cos(a) * 0.68 : 0;
      const dz = k ? Math.sin(a) * 0.68 : 0;
      if (k && !free(x + dx, z + dz, 0.35, { paved: false })) continue;
      if (rand() < 0.22) {
        // tipped over, rolled against the others
        put('drum_rusty', x + dx * 1.3, z + dz * 1.3, R(0, TAU), { y: 0.29, tiltZ: Math.PI / 2, tint: tint(PAINT_TINTS, 0.1), claim: 0.6, collide: 0.4 });
      } else {
        put('drum_rusty', x + dx, z + dz, R(0, TAU), { tiltX: R(-0.03, 0.03), tint: tint(PAINT_TINTS, 0.1), claim: 0.4, collide: 0.33 });
      }
    }
  };
  const kinds = [
    { name: 'drums', w: 3, max: 9, r: 0.9 },
    { name: 'crates', w: 2, max: 7, r: 1.0 },
    { name: 'rubble', w: 3, max: 10, r: 1.2 },
    { name: 'cable', w: 1.2, max: 5, r: 1.4 },
    { name: 'cart', w: 0.5, max: 2, r: 1.6 },
  ];
  const made = Object.fromEntries(kinds.map((k) => [k.name, 0]));
  const streetThing = (x, z, faceYaw) => {
    const open = kinds.filter((k) => made[k.name] < k.max && free(x, z, k.r, { paved: false }));
    if (!open.length) return false;
    let roll = rand() * open.reduce((s, k) => s + k.w, 0);
    const kind = open.find((k) => (roll -= k.w) < 0) || open[0];
    made[kind.name]++;
    const yaw = faceYaw + R(-0.4, 0.4);
    if (kind.name === 'drums') drumPile(x, z, 1 + Math.floor(rand() * 3));
    else if (kind.name === 'crates') {
      put('crates', x, z, yaw, { tint: tint(WOOD_TINTS), claim: 1.0, collide: 0.75 });
      if (rand() < 0.4) drumPile(x + Math.cos(yaw) * 1.2, z - Math.sin(yaw) * 1.2, 1);
    } else if (kind.name === 'rubble') put(rand() < 0.5 ? 'rubble_a' : 'rubble_b', x, z, yaw, { s: R(0.85, 1.15), tint: tint(STONE_TINTS), claim: 1.2, collide: 0.8 });
    else if (kind.name === 'cable') {
      // the coil at (x, z), its cable running off along the wall to a junction box
      put('cable_coil', x, z, yaw, { tint: tint(WOOD_TINTS), claim: 1.2 });
      layout.claim(x + Math.cos(yaw) * 2.3, z - Math.sin(yaw) * 2.3, 0.6);
    }
    else put('cart_broken', x, z, yaw, { tint: tint(WOOD_TINTS), claim: 1.6, collide: 0.9 });
    return true;
  };
  // along every road, both sides, a little off the kerb
  const roads = layout.roads;
  for (const road of roads) {
    for (let i = 0; i < road.points.length - 1; i++) {
      const [ax, az] = road.points[i];
      const [bx, bz] = road.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      for (const side of [-1, 1]) {
        const nx = -uz * side;
        const nz = ux * side;
        for (let t = 2; t < len - 2; t += R(3, 6)) {
          const off = road.width / 2 + R(1.0, 7);
          const x = ax + ux * t + nx * off;
          const z = az + uz * t + nz * off;
          // mostly against the buildings; now and then dumped at the roadside
          if (inPlot(x, z, 1) || rand() > (besideBuilding(x, z, 0.8) ? 0.6 : 0.1)) continue;
          streetThing(x, z, Math.atan2(-nx, -nz)); // fronts toward the road
        }
      }
    }
  }
  // alleys: between two buildings, away from the roads
  for (let i = 0, placed = 0; i < 1500 && placed < 10; i++) {
    const x = R(-115, 115);
    const z = R(-115, 115);
    if (layout.onRoad(x, z, 3) || inPlot(x, z, 1)) continue;
    let near = 0;
    for (const o of pre) {
      const dd = Math.hypot(x - o.x, z - o.z) - o.r;
      if (dd > 0.8 && dd < 3) near++;
    }
    if (near < 2) continue;
    if (streetThing(x, z, R(0, TAU))) placed++;
  }

  // ---------- burning drums at the corners ----------
  const corners = [];
  for (const road of roads) {
    for (const end of [road.points[0], road.points[road.points.length - 1]]) corners.push({ x: end[0], z: end[1], w: road.width });
  }
  let fires = 0;
  for (const c of corners) {
    if (fires >= 6) break;
    const a0 = rand() * TAU;
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k * TAU) / 8;
      const dist = c.w / 2 + R(2.2, 3.6);
      const x = c.x + Math.cos(a) * dist;
      const z = c.z + Math.sin(a) * dist;
      if (!free(x, z, 0.8, { paved: false }) || inPlot(x, z, 1) || hitsCollider(x, z, 0.6)) continue;
      drumPile(x, z, 1 + Math.floor(rand() * 2), true);
      for (let e = 0; e < 7; e++) particles.push({ x: x + R(-0.12, 0.12), y: 1.0, z: z + R(-0.12, 0.12), kind: 1, phase: rand(), period: R(1.4, 2.6), size: R(0.03, 0.06), rise: R(1.6, 2.8), drift: R(0.15, 0.4) });
      fires++;
      break;
    }
  }

  // ---------- bollards along the Processional Way ----------
  const lamps = world.lamps || [];
  for (const side of [-1, 1]) {
    for (let z = -24; z <= 56; z += 6) {
      const x = side * 8.3;
      if (layout.onRoad(x, z, 1.6)) continue; // a junction
      if (lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 1.6)) continue;
      if (layout.nearLandmark(x, z, 0.5) || layout.nearCuriosity(x, z, 0) || keptOut(x, z, 0.3) || hitsCollider(x, z, 0.3)) continue;
      put('bollard', x, z, R(0, TAU), { tiltX: R(-0.04, 0.04), tiltZ: R(-0.04, 0.04), claim: 0.4, collide: 0.18 });
    }
  }

  // ---------- steam vents in the pavements and alleys ----------
  const vents = [];
  const vent = (x, z, yaw) => {
    if (!free(x, z, 0.8, { paved: false }) || inPlot(x, z, 1) || hitsCollider(x, z, 0.6)) return false;
    if (vents.some((v) => Math.hypot(x - v[0], z - v[1]) < 12)) return false;
    put('steam_vent', x, z, yaw, { y: 0.005, claim: 0.8 });
    vents.push([x, z]);
    for (let k = 0; k < 8; k++) particles.push({ x: x + R(-0.3, 0.3), y: 0.15, z: z + R(-0.2, 0.2), kind: 0, phase: k / 8 + R(0, 0.1), period: R(3.5, 5.5), size: R(0.7, 1.1), rise: R(2.5, 4), drift: R(0.3, 0.8) });
    return true;
  };
  for (let i = 0; i < 60 && vents.length < 4; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    vent(side * R(5.4, 6.4), R(-20, 52), R(-0.1, 0.1));
  }
  for (let i = 0; i < 2000 && vents.length < 9; i++) {
    const x = R(-110, 110);
    const z = R(-110, 110);
    if (layout.onRoad(x, z, 0.8) || !layout.onRoad(x, z, 5) || !besideBuilding(x, z, 0.8, 3)) continue;
    vent(x, z, R(0, TAU));
  }

  // ---------- candles at the foot of the graveyard trees ----------
  for (const [x, z] of candleSpots) {
    if (!free(x, z, 0.25)) continue;
    put('candles', x, z, R(0, TAU), { s: R(0.9, 1.2), claim: 0.3 });
  }

  // ---------- dead grass over the open mud ----------
  // Clumped by a coarse noise field, thicker in the graveyards and round the trees.
  const lattice = new Map();
  const cell = (ix, iz) => {
    const key = ix * 7919 + iz;
    if (!lattice.has(key)) lattice.set(key, mulberry32(ix * 374761 + iz * 668265 + 303)());
    return lattice.get(key);
  };
  const noise = (x, z) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = cell(ix, iz) + (cell(ix + 1, iz) - cell(ix, iz)) * ux;
    const b = cell(ix, iz + 1) + (cell(ix + 1, iz + 1) - cell(ix, iz + 1)) * ux;
    return a + (b - a) * uz;
  };
  const tuft = (x, z) => {
    if (!layout.inBounds(x, z, 1) || keptOut(x, z, 0.2) || !layout.isClear(x, z, 0.12)) return false;
    return put('grass_dead', x, z, R(0, TAU), { tiltX: R(-0.15, 0.15), tiltZ: R(-0.15, 0.15), s: R(0.7, 1.45), sy: R(0.7, 1.6), tint: tint(GRASS_TINTS, 0.1) });
  };
  const MAX_GRASS = 1500;
  let grass = 0;
  for (const p of plots) {
    for (let i = 0; i < p.w * p.d * 0.6 && grass < MAX_GRASS; i++) {
      const [x, z] = p.toWorld(R(-p.w / 2 - 1, p.w / 2 + 1), R(-p.d / 2 - 1, p.d / 2 + 1));
      if (tuft(x, z)) grass++;
    }
  }
  for (const [tx, tz] of trees) {
    for (let i = 0; i < 25 && grass < MAX_GRASS; i++) {
      const a = R(0, TAU);
      const r = R(0.9, 4);
      if (tuft(tx + Math.cos(a) * r, tz + Math.sin(a) * r)) grass++;
    }
  }
  for (let i = 0; i < 30000 && grass < MAX_GRASS; i++) {
    const x = R(-128, 128);
    const z = R(-128, 128);
    const n = noise(x / 11, z / 11) * 0.7 + noise(x / 3.3, z / 3.3) * 0.3;
    if (rand() > (n - 0.45) * 2.2) continue;
    const k = 1 + Math.floor(rand() * 3); // a clump of a few
    for (let j = 0; j < k && grass < MAX_GRASS; j++) if (tuft(x + R(-0.6, 0.6), z + R(-0.6, 0.6))) grass++;
  }

  // ---------- build: one instanced group per asset ----------
  const root = new THREE.Group();
  root.name = 'clutter';
  const glows = new Map(); // asset -> InstancedMesh of its glowing part
  for (const [name, list] of copies) {
    const group = instanceAsset(lib, name, list.map((c) => c.m));
    if (!group) continue;
    group.traverse((im) => {
      if (!im.isInstancedMesh) return;
      if (im.material.name?.startsWith('glow_')) {
        glows.set(name, im);
        for (let i = 0; i < list.length; i++) im.setColorAt(i, new THREE.Color(1, 1, 1));
      } else if (list.some((c) => c.tint)) {
        const col = new THREE.Color();
        list.forEach((c, i) => im.setColorAt(i, c.tint ? col.setRGB(...c.tint) : col.setRGB(1, 1, 1)));
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
    root.add(group);
  }
  scene.add(root);

  // Fire and candles flicker, each copy on its own; a few bollard bands are failing.
  const flicker = (name, speed, depth, dying = 0) => {
    const im = glows.get(name);
    if (!im) return;
    const n = im.count;
    const phase = Array.from({ length: n }, () => rand() * 100);
    const fails = Array.from({ length: n }, () => rand() < dying);
    const col = new THREE.Color();
    animated.push((t) => {
      for (let i = 0; i < n; i++) {
        const p = phase[i];
        let f = 1 - depth * (0.5 + 0.25 * Math.sin(t * speed + p) + 0.25 * Math.sin(t * speed * 2.7 + p * 1.7));
        if (fails[i] && Math.sin(t * 0.9 + p) > 0.55 && Math.sin(t * 23 + p) > -0.2) f = 0.06;
        im.setColorAt(i, col.setScalar(f));
      }
      im.instanceColor.needsUpdate = true;
    });
  };
  flicker('drum_burning', 9, 0.45);
  flicker('candles', 11, 0.35);
  flicker('bollard', 1, 0.15, 0.3);

  const fx = risingParticles(particles);
  if (fx) {
    scene.add(fx);
    animated.push((t) => {
      fx.material.uniforms.uTime.value = t;
    });
  }

  let calls = fx ? 1 : 0;
  let triangles = fx ? particles.length * 2 : 0;
  root.traverse((o) => {
    if (!o.isInstancedMesh) return;
    calls++;
    triangles += ((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3) * o.count;
  });
  const counts = Object.fromEntries([...copies].map(([k, v]) => [k, v.length]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.info(`[clutter] ${total} copies in ${plots.length} graveyards and the streets, ${particles.length} puffs: ${calls} draw calls, ${Math.round(triangles)} triangles`, JSON.stringify(counts));
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')) {
    const at = (name) => (copies.get(name) || []).map((c) => [Math.round(c.m.elements[12]), Math.round(c.m.elements[14])]);
    const where = { plots: plots.map((p) => [Math.round(p.cx), Math.round(p.cz), p.w, p.d]), fires: at('drum_burning'), vents: at('steam_vent'), trees: trees.map(([x, z]) => [Math.round(x), Math.round(z)]), crates: at('crates'), rubble: [...at('rubble_a'), ...at('rubble_b')], cable: at('cable_coil'), cart: at('cart_broken'), columns: at('column_fallen') };
    console.info('[clutter] where', JSON.stringify(where));
  }
  return { root, counts, calls, triangles };
}

// Steam from the vents, embers from the fires and mist over the graves: one
// instanced quad per puff, turned to the camera and animated in the vertex
// shader, so the whole lot is one draw call and costs nothing per frame.
// Steam and mist blend over what is behind them; embers add light.
const PARTICLE_VS = /* glsl */ `
uniform float uTime;
attribute vec3 aOrigin;
attribute vec4 aParams; // kind, phase, period, size
attribute vec2 aMove;   // rise, drift
varying vec2 vUv;
varying float vAlpha;
varying float vKind;
#include <fog_pars_vertex>
void main() {
  float kind = aParams.x;
  float life = fract(uTime / aParams.z + aParams.y);
  vec3 p = aOrigin;
  float size = aParams.w;
  float alpha;
  if (kind < 0.5) {
    p.y += life * aMove.x;
    p.x += sin(uTime * 0.7 + aParams.y * 20.0) * aMove.y * life;
    p.z += cos(uTime * 0.5 + aParams.y * 13.0) * aMove.y * life;
    size *= 0.45 + life * 1.7;
    alpha = smoothstep(0.0, 0.12, life) * (1.0 - life);
  } else if (kind < 1.5) {
    p.y += life * aMove.x;
    p.x += sin(uTime * 3.0 + aParams.y * 40.0) * aMove.y * life;
    p.z += cos(uTime * 2.6 + aParams.y * 31.0) * aMove.y * life;
    size *= 1.0 - life * 0.7;
    alpha = (1.0 - life) * step(0.03, life);
  } else {
    p.x += sin(uTime * 0.05 + aParams.y * 6.2832) * aMove.y;
    p.z += cos(uTime * 0.04 + aParams.y * 6.2832) * aMove.y;
    alpha = 0.55 + 0.45 * sin(uTime * 0.2 + aParams.y * 6.2832);
  }
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  mvPosition.xy += position.xy * size;
  gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  vAlpha = alpha;
  vKind = kind;
  #include <fog_vertex>
}`;

const PARTICLE_FS = /* glsl */ `
uniform vec3 uSteam;
uniform vec3 uEmber;
uniform vec3 uMist;
varying vec2 vUv;
varying float vAlpha;
varying float vKind;
#include <fog_pars_fragment>
void main() {
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  float ff = 0.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      ff = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      ff = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  if (vKind > 0.5 && vKind < 1.5) {
    float a = smoothstep(1.0, 0.0, r);
    gl_FragColor = vec4(uEmber * a * a * vAlpha * (1.0 - ff), 0.0);
  } else {
    float soft = smoothstep(1.0, 0.05, r);
    soft *= 0.8 + 0.2 * sin(c.x * 11.0 + vAlpha * 4.0) * sin(c.y * 9.0 - vAlpha * 2.0);
    bool steam = vKind < 0.5;
    vec3 col = steam ? uSteam : uMist;
    float a = soft * vAlpha * (steam ? 0.16 : 0.06);
    #ifdef USE_FOG
      col = mix(col, fogColor, ff);
    #endif
    gl_FragColor = vec4(col * a, a);
  }
}`;

function risingParticles(list) {
  if (!list.length) return null;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const origin = new Float32Array(list.length * 3);
  const params = new Float32Array(list.length * 4);
  const move = new Float32Array(list.length * 2);
  list.forEach((p, i) => {
    origin.set([p.x, p.y, p.z], i * 3);
    params.set([p.kind, p.phase, p.period, p.size], i * 4);
    move.set([p.rise, p.drift], i * 2);
  });
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origin, 3));
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
  geo.setAttribute('aMove', new THREE.InstancedBufferAttribute(move, 2));
  geo.instanceCount = list.length;
  const material = new THREE.ShaderMaterial({
    name: 'clutter_particles',
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uSteam: { value: new THREE.Color(0.26, 0.31, 0.3) }, uEmber: { value: new THREE.Color(1.0, 0.45, 0.12) }, uMist: { value: new THREE.Color(0.3, 0.36, 0.46) } },
    ]),
    vertexShader: PARTICLE_VS,
    fragmentShader: PARTICLE_FS,
    transparent: true,
    depthWrite: false,
    fog: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'clutter_particles';
  mesh.frustumCulled = false; // the quads move in the shader
  mesh.renderOrder = 2;
  return mesh;
}
