// Atmosphere: rain, ghost-wisps, lightning, bell shockwaves and fog by weather.
import * as THREE from 'three';

const WEATHER = {
  'acid rain': { rain: 1.0, tint: 0x8fbf7a, fog: 0.017 },
  'black drizzle': { rain: 0.45, tint: 0x55606e, fog: 0.019 },
  'grave-fog': { rain: 0.12, tint: 0x6f7c8a, fog: 0.034 },
  'static storm': { rain: 1.0, tint: 0x9aa7ff, fog: 0.015, lightning: true },
  'still, cold air': { rain: 0, tint: 0x6f7c8a, fog: 0.013 },
};

function spriteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createFx(scene, camera, { hemi, moon, world }) {
  const fx = {};
  const baseHemi = hemi.intensity;
  const baseMoon = moon.intensity;
  let weather = WEATHER['acid rain'];

  // ---------- rain ----------
  const N = 6000;
  const AREA = 70;
  const HEIGHT = 40;
  const pos = new Float32Array(N * 6);
  const speed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() - 0.5) * AREA;
    const y = Math.random() * HEIGHT;
    const z = (Math.random() - 0.5) * AREA;
    pos.set([x, y, z, x + 0.05, y - 0.7, z], i * 6);
    speed[i] = 22 + Math.random() * 14;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: weather.tint, transparent: true, opacity: 0.32 });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  scene.add(rain);

  // ---------- wisps near the haunted places ----------
  const sprite = spriteTexture();
  const anchors = world.landmarks.filter((l) => ['pool', 'well', 'shrine', 'cathedral'].includes(l.type));
  const W = 160;
  const wispPos = new Float32Array(W * 3);
  const wispSeed = [];
  for (let i = 0; i < W; i++) {
    const a = anchors[i % anchors.length];
    const r = Math.random() * (a.radius + 4);
    const ang = Math.random() * Math.PI * 2;
    wispSeed.push({ cx: a.x + Math.cos(ang) * r, cz: a.z + Math.sin(ang) * r, h: 0.6 + Math.random() * 3.5, p: Math.random() * 100, s: 0.2 + Math.random() * 0.5 });
  }
  const wispGeo = new THREE.BufferGeometry();
  wispGeo.setAttribute('position', new THREE.BufferAttribute(wispPos, 3));
  const wisps = new THREE.Points(
    wispGeo,
    new THREE.PointsMaterial({ map: sprite, color: 0x7df9ff, size: 0.55, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  );
  wisps.frustumCulled = false;
  scene.add(wisps);

  // ---------- lightning ----------
  let flash = 0;
  let nextBolt = 8;
  fx.lightning = () => {
    flash = 1;
  };

  // ---------- bell / effect rings ----------
  const rings = [];
  fx.ring = (x, z, color = 0x7df9ff, size = 40) => {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 64),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.15, z);
    scene.add(mesh);
    rings.push({ mesh, age: 0, size });
  };
  let shake = 0;
  fx.shake = (amount = 0.25) => (shake = Math.max(shake, amount));

  fx.setWeather = (name) => {
    weather = WEATHER[name] || WEATHER['acid rain'];
    rainMat.color.set(weather.tint);
  };

  fx.update = (t, dt) => {
    // rain follows the camera
    const visible = Math.floor(N * weather.rain);
    rainGeo.setDrawRange(0, visible * 2);
    rainMat.opacity = 0.18 + 0.2 * weather.rain;
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < visible; i++) {
      const k = i * 6;
      let y = pos[k + 1] - speed[i] * dt;
      if (y < 0) {
        y += HEIGHT;
        pos[k] = cx + (Math.random() - 0.5) * AREA;
        pos[k + 2] = cz + (Math.random() - 0.5) * AREA;
      }
      pos[k + 1] = y;
      pos[k + 3] = pos[k] + 0.05;
      pos[k + 4] = y - 0.7;
      pos[k + 5] = pos[k + 2];
    }
    rainGeo.attributes.position.needsUpdate = true;

    for (let i = 0; i < W; i++) {
      const s = wispSeed[i];
      wispPos[i * 3] = s.cx + Math.sin(t * s.s + s.p) * 1.5;
      wispPos[i * 3 + 1] = s.h + Math.sin(t * s.s * 1.7 + s.p) * 0.6;
      wispPos[i * 3 + 2] = s.cz + Math.cos(t * s.s * 0.8 + s.p) * 1.5;
    }
    wispGeo.attributes.position.needsUpdate = true;
    wisps.material.opacity = 0.55 + 0.25 * Math.sin(t * 0.7);

    // fog density eases toward the weather's value
    scene.fog.density += (weather.fog - scene.fog.density) * Math.min(1, dt * 0.5);

    if (weather.lightning) {
      nextBolt -= dt;
      if (nextBolt <= 0) {
        flash = 1;
        nextBolt = 6 + Math.random() * 12;
        fx.onThunder?.();
      }
    }
    if (flash > 0) {
      const f = flash * (Math.random() > 0.3 ? 1 : 0.2);
      hemi.intensity = baseHemi + f * 4;
      moon.intensity = baseMoon + f * 3;
      scene.backgroundIntensity = 1 + f * 2.2; // the clouds light up from inside
      flash = Math.max(0, flash - dt * 2.5);
    } else {
      hemi.intensity = baseHemi;
      moon.intensity = baseMoon;
      scene.backgroundIntensity = 1;
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt;
      const s = 1 + r.age * r.size * 0.4;
      r.mesh.scale.set(s, s, s);
      r.mesh.material.opacity = Math.max(0, 0.9 - r.age * 0.35);
      if (r.age > 2.6) {
        scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        rings.splice(i, 1);
      }
    }

    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 0.6);
    }
  };

  return fx;
}
