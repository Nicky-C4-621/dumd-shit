// Where things may go. The city's ground plan is data, in content/world.json:
//
//   "ground": {
//     "roads": [ { "name": "...", "width": 9, "points": [[x, z], [x, z], ...] } ],
//     "paved": [ { "shape": "rect", "x": 0, "z": 20, "w": 18, "d": 120 },
//                { "shape": "circle", "x": -14, "z": 22, "r": 7 },
//                { "shape": "ring", "x": 62, "z": 6, "r0": 20, "r1": 25 } ]
//   }
//
// Roads are cobbled and kerbed; paved areas are flagstones (squares, plazas,
// pavements). Everything that builds the city asks the layout before placing
// anything, and claims the ground it takes, so buildings, props, roads and
// landmarks never land on one another.

export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export function createLayout(world) {
  const roads = world.ground?.roads || [];
  const paved = world.ground?.paved || [];
  const bounds = world.bounds || { minX: -130, maxX: 130, minZ: -130, maxZ: 130 };
  const occupied = []; // { x, z, r } claimed by buildings and props

  function onRoad(x, z, pad = 0) {
    if (!roads.length) return Math.abs(x) < 9 + pad && z > -40 - pad && z < 80 + pad; // before there was a plan
    for (const r of roads) {
      for (let i = 0; i < r.points.length - 1; i++) {
        const [ax, az] = r.points[i];
        const [bx, bz] = r.points[i + 1];
        if (distToSegment(x, z, ax, az, bx, bz) < r.width / 2 + pad) return true;
      }
    }
    return false;
  }

  function onPaved(x, z, pad = 0) {
    for (const p of paved) {
      if (p.shape === 'rect') {
        if (Math.abs(x - p.x) < p.w / 2 + pad && Math.abs(z - p.z) < p.d / 2 + pad) return true;
      } else if (p.shape === 'circle') {
        if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return true;
      } else if (p.shape === 'ring') {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > p.r0 - pad && d < p.r1 + pad) return true;
      }
    }
    return false;
  }

  function nearLandmark(x, z, pad = 0) {
    for (const l of world.landmarks) if (Math.hypot(x - l.x, z - l.z) < l.radius + pad) return true;
    return false;
  }

  function nearCuriosity(x, z, pad = 0) {
    for (const c of world.curiosities || []) if (Math.hypot(x - c.x, z - c.z) < 4 + pad) return true;
    return false;
  }

  function nearOccupied(x, z, r = 0) {
    for (const o of occupied) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return true;
    return false;
  }

  function inBounds(x, z, margin = 0) {
    return x > bounds.minX + margin && x < bounds.maxX - margin && z > bounds.minZ + margin && z < bounds.maxZ - margin;
  }

  return {
    roads,
    paved,
    occupied,
    bounds,
    onRoad,
    onPaved,
    nearLandmark,
    nearCuriosity,
    nearOccupied,
    inBounds,
    // Free for something of radius r? Pass { roads: false } etc. to allow it
    // on that kind of ground (a bollard on a pavement, a grave in the mud).
    isClear(x, z, r, { roads: checkRoads = true, paved: checkPaved = true, landmarks = true, curiosities = true } = {}) {
      if (checkRoads && onRoad(x, z, r)) return false;
      if (checkPaved && onPaved(x, z, r)) return false;
      if (landmarks && nearLandmark(x, z, r)) return false;
      if (curiosities && nearCuriosity(x, z, r)) return false;
      return !nearOccupied(x, z, r);
    },
    claim(x, z, r) {
      occupied.push({ x, z, r });
    },
  };
}
