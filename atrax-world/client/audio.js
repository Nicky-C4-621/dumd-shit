// Ambient sound synthesized with WebAudio (no audio files): rain hiss,
// a low two-voice drone, bells and thunder. Starts only after a click.
export class Ambience {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.on = false;
  }

  start() {
    if (this.ctx) return this.resume();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(ctx.destination);

    // rain: filtered white noise
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.16;
    noise.connect(hp).connect(lp).connect(this.rainGain).connect(this.master);
    noise.start();

    // drone: two detuned low oscillators through a slow-moving filter
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 220;
    droneFilter.Q.value = 6;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.09;
    for (const f of [55, 55.4, 82.4]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(droneFilter);
      o.start();
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(droneFilter.frequency);
    lfo.start();
    droneFilter.connect(droneGain).connect(this.master);

    this.on = true;
    this.master.gain.linearRampToValueAtTime(0.7, ctx.currentTime + 3);
  }

  resume() {
    if (!this.ctx) return;
    this.ctx.resume();
    this.on = true;
    this.master.gain.linearRampToValueAtTime(0.7, this.ctx.currentTime + 1);
  }

  toggle() {
    if (!this.ctx) return this.start();
    if (this.on) {
      this.master.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.5);
      this.on = false;
    } else this.resume();
  }

  setRain(amount) {
    if (this.rainGain) this.rainGain.gain.linearRampToValueAtTime(0.03 + 0.16 * amount, this.ctx.currentTime + 2);
  }

  bell(base = 98) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // Inharmonic partials make it sound like a large, old bell.
    for (const [ratio, amp] of [[0.5, 0.5], [1, 0.6], [1.19, 0.3], [1.56, 0.25], [2, 0.2], [2.74, 0.12], [3.76, 0.06]]) {
      const o = ctx.createOscillator();
      o.frequency.value = base * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * 0.5, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 6 / ratio + 1);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 8);
    }
  }

  thunder() {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let v = 0;
    for (let i = 0; i < len; i++) {
      v = v * 0.985 + (Math.random() * 2 - 1) * 0.15;
      d[i] = v * Math.exp(-i / (ctx.sampleRate * 0.9));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    const g = ctx.createGain();
    g.gain.value = 1.4;
    src.connect(lp).connect(g).connect(this.master);
    src.start(t + 0.4 + Math.random() * 1.2);
  }
}
