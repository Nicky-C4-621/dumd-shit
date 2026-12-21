// Keeps Atrax's API spending bounded: a daily dollar cap and a calls-per-minute
// cap. When either is hit, the mind falls back to the scripted "dormant" brain
// until the window resets, so the world keeps working and the bill stays known.
import fs from 'node:fs';
import path from 'node:path';

export class Budget {
  constructor({ dailyUsd, maxCallsPerMinute, pricing, dir = null, now = () => Date.now() }) {
    this.dailyUsd = dailyUsd;
    this.maxCallsPerMinute = maxCallsPerMinute;
    this.pricing = pricing;
    this.dir = dir;
    this.now = now;
    this.calls = [];
    this.day = this._today();
    this.spentToday = 0;
    this.totals = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 };
    if (dir) this._load();
  }

  _today() {
    return new Date(this.now()).toISOString().slice(0, 10);
  }
  get file() {
    return path.join(this.dir, 'budget.json');
  }
  _load() {
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (saved.day === this.day) this.spentToday = saved.spentToday || 0;
      this.totals = { ...this.totals, ...saved.totals };
    } catch {
      /* first run */
    }
  }
  _save() {
    if (!this.dir) return;
    fs.writeFileSync(this.file, JSON.stringify({ day: this.day, spentToday: this.spentToday, totals: this.totals }));
  }

  _roll() {
    const d = this._today();
    if (d !== this.day) {
      this.day = d;
      this.spentToday = 0;
    }
  }

  // Returns null if a call is allowed, or a short reason if not.
  check() {
    this._roll();
    const t = this.now();
    this.calls = this.calls.filter((c) => t - c < 60_000);
    if (this.spentToday >= this.dailyUsd) return `daily budget of $${this.dailyUsd} reached`;
    if (this.calls.length >= this.maxCallsPerMinute) return 'too many thoughts this minute';
    return null;
  }

  noteCall() {
    this.calls.push(this.now());
  }

  // `usage` is the API response's usage object.
  record(usage = {}) {
    this._roll();
    const input = usage.input_tokens || 0;
    const output = usage.output_tokens || 0;
    const cacheRead = usage.cache_read_input_tokens || 0;
    const cacheWrite = usage.cache_creation_input_tokens || 0;
    const p = this.pricing;
    const usd = (input * p.input + output * p.output + cacheRead * p.cacheRead + cacheWrite * p.cacheWrite) / 1e6;
    this.spentToday += usd;
    this.totals.calls += 1;
    this.totals.input += input;
    this.totals.output += output;
    this.totals.cacheRead += cacheRead;
    this.totals.cacheWrite += cacheWrite;
    this.totals.usd += usd;
    this._save();
    return usd;
  }

  snapshot() {
    this._roll();
    return {
      day: this.day,
      spentToday: Number(this.spentToday.toFixed(4)),
      dailyUsd: this.dailyUsd,
      totals: { ...this.totals, usd: Number(this.totals.usd.toFixed(4)) },
    };
  }
}
