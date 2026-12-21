// Atrax's body: black bell-iron plate, a horned helm with an ember visor,
// a tattered cape, and a blade with a cold blue rune.
//
// The body comes from the Blender model (blender/hmkit/characters.py) when it
// has loaded, or is built here from primitives when it has not. Both give the
// same named pivots (body, head, arms, sword, cape), so poses and emotes
// animate either one the same way.
import * as THREE from 'three';

const plate = () => new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.32, metalness: 0.92 });
const glow = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });

// Poses each emote moves toward; values are blended every frame.
const POSES = {
  idle: { lean: 0, drop: 0, headYaw: 0, headPitch: 0, sword: 'planted' },
  stand_vigil: { lean: 0, drop: 0, headYaw: 0, headPitch: 0.08, sword: 'planted' },
  bow: { lean: 0.55, drop: 0, headYaw: 0, headPitch: 0.3, sword: 'hip', hold: 2.2 },
  kneel: { lean: 0.15, drop: 0.55, headYaw: 0, headPitch: 0.35, sword: 'planted', hold: 4 },
  salute: { lean: 0, drop: 0, headYaw: 0, headPitch: -0.05, sword: 'raised', hold: 2.5 },
  draw_sword: { lean: 0.05, drop: 0.05, headYaw: 0, headPitch: 0, sword: 'guard' },
  sheathe_sword: { lean: 0, drop: 0, headYaw: 0, headPitch: 0, sword: 'hip' },
  look_around: { lean: 0, drop: 0, headYaw: 0, headPitch: -0.05, sword: 'planted', scan: true, hold: 4 },
  pray: { lean: 0.12, drop: 0.1, headYaw: 0, headPitch: 0.5, sword: 'planted', hold: 4 },
  laugh_grimly: { lean: -0.08, drop: 0, headYaw: 0, headPitch: -0.2, sword: 'planted', shake: true, hold: 2 },
  raise_lantern: { lean: 0, drop: 0, headYaw: 0, headPitch: -0.1, sword: 'hip', hold: 3, lantern: true },
};

// Where the sword sits (its pivot is the cross-guard; the blade runs 1.2 m down -y).
const SWORD = {
  planted: { pos: [0, 1.22, 0.55], rot: [0, 0, 0] }, // point-down before him, hands on the grip
  hip: { pos: [-0.42, 1.12, 0.2], rot: [0.25, 0, 0.15] },
  raised: { pos: [0.62, 2.85, 0.5], rot: [Math.PI, 0, 0.05] },
  guard: { pos: [0.42, 1.45, 0.75], rot: [Math.PI - 0.9, 0, -0.45] },
};

// Shoulder rotations [x, z] for each sword position: right arm, left arm.
const ARMS = {
  planted: { r: [-0.77, -0.58], l: [-0.77, 0.58] },
  hip: { r: [0.05, 0.1], l: [0.05, -0.1] },
  raised: { r: [-2.6, -0.1], l: [0.05, -0.1] },
  guard: { r: [-1.0, -0.35], l: [-0.85, 0.45] },
};

function tabardMaterial() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#2a0408';
  g.fillRect(0, 0, 64, 128);
  g.strokeStyle = '#ff2a3d';
  g.lineWidth = 4;
  g.shadowColor = '#ff2a3d';
  g.shadowBlur = 8;
  g.beginPath();
  g.arc(32, 40, 16, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(14, 58);
  g.lineTo(50, 22);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.9, side: THREE.DoubleSide });
}

function knightFromAsset(assets) {
  const root = assets.clone('knight');
  const get = (n) => root.getObjectByName(n);
  const p = {
    root,
    body: get('K_Body'),
    head: get('K_Head'),
    armL: get('K_ArmL'),
    armR: get('K_ArmR'),
    sword: get('K_Sword'),
    rune: get('K_Rune'),
    visor: get('K_Visor'),
    cape: get('K_Cape'),
    tabard: get('K_Tabard'),
    lantern: get('K_Lantern'),
  };
  if (Object.values(p).some((v) => !v) || !p.cape.isMesh || !p.tabard.isMesh) return null;
  p.visorMat = glow(0xff2a3d); // each knight owns its visor colour: it is animated
  p.visor.traverse((o) => o.isMesh && (o.material = p.visorMat));
  p.cape.geometry = p.cape.geometry.clone(); // rippled per knight
  p.tabard.material = tabardMaterial();
  p.visorY = 0.27;
  return p;
}

function knightFromPrimitives() {
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans and drops
  root.add(body);
  const m = plate();
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.34), m);
    leg.position.set(s * 0.2, 0.53, 0);
    body.add(leg);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), m);
    knee.position.set(s * 0.2, 0.62, 0.15);
    body.add(knee);
  }
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.36, 1.05, 10), m);
  torso.position.y = 1.55;
  body.add(torso);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.12), m);
  ridge.position.set(0, 1.58, 0.43);
  body.add(ridge);
  const tabard = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.0), tabardMaterial());
  tabard.position.set(0, 1.0, 0.4);
  body.add(tabard);
  for (const s of [-1, 1]) {
    const pa = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), m);
    pa.scale.set(1.15, 0.8, 1);
    pa.position.set(s * 0.58, 2.05, 0);
    body.add(pa);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.35, 6), m);
    spike.position.set(s * 0.72, 2.3, 0);
    spike.rotation.z = -s * 0.5;
    body.add(spike);
  }
  const arm = (s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.62, 1.95, 0.05);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.24), m);
    mesh.position.y = -0.45;
    pivot.add(mesh);
    body.add(pivot);
    return pivot;
  };
  const armL = arm(-1);
  const armR = arm(1);
  const head = new THREE.Group();
  head.position.set(0, 2.12, 0);
  body.add(head);
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.48, 12), m);
  helm.position.y = 0.26;
  head.add(helm);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 12), m);
  crown.position.y = 0.61;
  head.add(crown);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5, 6), m);
    horn.position.set(s * 0.27, 0.54, -0.02);
    horn.rotation.z = -s * 0.9;
    horn.rotation.x = -0.3;
    head.add(horn);
  }
  const visorMat = glow(0xff2a3d);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 0.05), visorMat);
  visor.position.set(0, 0.3, 0.25);
  head.add(visor);
  const crack = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.05), visorMat);
  crack.position.set(0.07, 0.23, 0.25);
  crack.rotation.z = 0.4;
  head.add(crack);
  const capeGeo = new THREE.PlaneGeometry(1.1, 2.0, 6, 12);
  capeGeo.translate(0, -1.0, 0);
  const cape = new THREE.Mesh(capeGeo, new THREE.MeshStandardMaterial({ color: 0x140508, roughness: 0.95, side: THREE.DoubleSide }));
  cape.position.set(0, 2.06, -0.36);
  body.add(cape);
  const sword = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.025), new THREE.MeshStandardMaterial({ color: 0x2a2d36, metalness: 1, roughness: 0.2 }));
  blade.position.y = -0.6;
  const rune = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.95, 0.03), glow(0x7df9ff));
  rune.position.y = -0.62;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.08), m);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26), m);
  grip.position.y = 0.14;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), glow(0xff2a3d));
  pommel.position.y = 0.3;
  sword.add(blade, rune, guard, grip, pommel);
  root.add(sword);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glow(0xffb36b));
  lantern.position.y = -1.1;
  armR.add(lantern);
  return { root, body, head, armL, armR, sword, rune, visorMat, cape, lantern, visorY: 0.3 };
}

export function createKnight(assets = null) {
  const parts = (assets?.has('knight') && knightFromAsset(assets)) || knightFromPrimitives();
  const { root, body, head, armL, armR, sword, rune, visorMat, cape, lantern } = parts;
  lantern.visible = false;
  const visorLight = new THREE.PointLight(0xff2a3d, 6, 7, 2);
  visorLight.position.set(0, parts.visorY, 0.6);
  head.add(visorLight);
  const capeGeo = cape.geometry;
  const capeBase = capeGeo.attributes.position.array.slice();

  const state = { target: POSES.idle, until: 0, base: 'stand_vigil', thinking: false, dormant: false, t0: 0 };
  const cur = { lean: 0, drop: 0, headYaw: 0, headPitch: 0, rx: 0, rz: 0, lx: 0, lz: 0 };
  const swordPos = new THREE.Vector3(...SWORD.planted.pos);
  const swordRot = new THREE.Euler(...SWORD.planted.rot);
  const tmp = new THREE.Vector3();

  function setEmote(kind, now) {
    const p = POSES[kind] || POSES.idle;
    if (p.hold) {
      state.target = p;
      state.until = now + p.hold;
    } else {
      state.base = kind in POSES ? kind : 'idle';
      state.target = p;
      state.until = 0;
    }
    state.t0 = now;
  }

  function update(t, dt, moving) {
    if (state.until && t > state.until) {
      state.target = POSES[state.base] || POSES.idle;
      state.until = 0;
    }
    const tg = state.target;
    const k = 1 - Math.exp(-dt * 5);
    cur.lean += (tg.lean - cur.lean) * k;
    cur.drop += ((moving ? 0 : tg.drop) - cur.drop) * k;
    const yawT = tg.scan ? Math.sin((t - state.t0) * 1.6) * 0.9 : tg.headYaw;
    cur.headYaw += (yawT - cur.headYaw) * k;
    cur.headPitch += (tg.headPitch - cur.headPitch) * k;

    body.rotation.x = cur.lean;
    body.position.y = -cur.drop + (moving ? Math.abs(Math.sin(t * 7)) * 0.05 : 0);
    body.position.x = tg.shake ? Math.sin(t * 30) * 0.015 : 0;
    head.rotation.y = cur.headYaw;
    head.rotation.x = cur.headPitch;
    lantern.visible = !!tg.lantern;

    // Arms follow the sword; walking swings them; a raised lantern lifts the right.
    const mode = moving ? 'hip' : tg.sword;
    const arms = ARMS[mode] || ARMS.planted;
    const swing = moving ? Math.sin(t * 7) * 0.35 : 0;
    const rT = tg.lantern ? [-2.3, 0] : arms.r;
    cur.rx += (rT[0] + swing - cur.rx) * k;
    cur.rz += (rT[1] - cur.rz) * k;
    cur.lx += (arms.l[0] - swing - cur.lx) * k;
    cur.lz += (arms.l[1] - cur.lz) * k;
    armR.rotation.set(cur.rx, 0, cur.rz);
    armL.rotation.set(cur.lx, 0, cur.lz);

    const sp = SWORD[mode] || SWORD.planted;
    swordPos.lerp(tmp.set(...sp.pos), k);
    swordRot.x += (sp.rot[0] - swordRot.x) * k;
    swordRot.y += (sp.rot[1] - swordRot.y) * k;
    swordRot.z += (sp.rot[2] - swordRot.z) * k;
    sword.position.copy(swordPos);
    sword.position.y -= cur.drop;
    sword.rotation.copy(swordRot);

    // Cape ripples in the wind; more when walking.
    const pos = capeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = capeBase[i * 3 + 1];
      const x = capeBase[i * 3];
      const depth = -y; // 0 at the shoulders, 2 at the hem
      pos.array[i * 3 + 2] = capeBase[i * 3 + 2] - depth * (moving ? 0.35 : 0.08) + Math.sin(t * 2.4 + depth * 2.2 + x * 3) * 0.06 * depth;
    }
    pos.needsUpdate = true;

    // Visor: steady ember, brighter and pulsing while thinking, dim when dormant.
    const pulse = state.thinking ? 0.6 + 0.4 * Math.sin(t * 9) : 1;
    visorLight.intensity = (state.dormant ? 2 : 6) * pulse;
    visorMat.color.setRGB(state.dormant ? 0.5 : 1, state.thinking ? 0.35 : 0.16, state.thinking ? 0.3 : 0.24);
    rune.visible = !state.dormant || Math.sin(t * 2) > 0;
  }

  return {
    group: root,
    head,
    setEmote,
    setThinking: (v) => (state.thinking = v),
    setDormant: (v) => (state.dormant = v),
    update,
  };
}

// A visitor: a hooded figure carrying a lantern in their colour.
function travellerFromAsset(assets, color) {
  const root = assets.clone('traveller');
  const get = (n) => root.getObjectByName(n);
  const eyes = get('T_Eyes');
  const hem = get('T_Hem');
  const lantern = get('T_Lantern');
  const core = get('T_LanternCore');
  const cloak = get('T_Cloak');
  if (!eyes?.isMesh || !hem?.isMesh || !lantern || !core?.isMesh || !cloak) return null;
  const lit = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  eyes.material = lit;
  core.material = lit;
  hem.material = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.8 });
  return { group: root, lantern, cloak };
}

function travellerFromPrimitives(color) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x2a2a34, roughness: 0.85 });
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.55, 10), cloth);
  cloak.position.y = 0.78;
  g.add(cloak);
  // A thin hem of light in the traveller's colour, so silhouettes read in the dark.
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.022, 6, 28), new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.8 }));
  hem.rotation.x = Math.PI / 2;
  hem.position.y = 0.04;
  g.add(hem);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshStandardMaterial({ color: 0x2a2a34, roughness: 0.85, side: THREE.DoubleSide }));
  hood.position.y = 1.58;
  hood.rotation.x = -0.25;
  g.add(hood);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  face.position.set(0, 1.5, 0.05);
  g.add(face);
  const eyes = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.025), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  eyes.position.set(0, 1.53, 0.2);
  g.add(eyes);
  const lantern = new THREE.Group();
  lantern.position.set(0.38, 0.85, 0.15);
  lantern.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color, toneMapped: false })));
  g.add(lantern);
  return { group: g, lantern, cloak };
}

export function createTraveller(color, isLocal = false, assets = null) {
  const parts = (assets?.has('traveller') && travellerFromAsset(assets, color)) || travellerFromPrimitives(color);
  const { group, lantern, cloak } = parts;
  const baseY = lantern.position.y;
  if (isLocal) lantern.add(new THREE.PointLight(color, 2.2, 7, 2));
  return {
    group,
    update(t, moving) {
      lantern.position.y = baseY + (moving ? Math.sin(t * 9) * 0.05 : Math.sin(t * 2) * 0.02);
      cloak.rotation.z = moving ? Math.sin(t * 9) * 0.03 : 0;
    },
  };
}
