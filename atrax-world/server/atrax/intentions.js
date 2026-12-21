// Atrax's intentions: a short, self-written to-do list that carries its plans
// across moments (each moment is otherwise a fresh mind). Resolved intentions
// are kept as history for the study.
import fs from 'node:fs';
import path from 'node:path';

export class Intentions {
  constructor({ dir = null, now = () => Date.now(), max = 6 } = {}) {
    this.dir = dir;
    this.now = now;
    this.max = max;
    this.active = [];
    this.resolved = [];
    if (dir) this._load();
  }
  get file() {
    return path.join(this.dir, 'intentions.json');
  }
  _load() {
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      const s = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.active = s.active || [];
      this.resolved = s.resolved || [];
    } catch {
      /* first run */
    }
  }
  _save() {
    if (!this.dir) return;
    fs.writeFileSync(this.file, JSON.stringify({ active: this.active, resolved: this.resolved.slice(-200) }, null, 2));
  }
  add(text) {
    const clean = String(text || '').trim().slice(0, 240);
    if (!clean) throw new Error('empty intention');
    if (this.active.length >= this.max) throw new Error(`you already hold ${this.max} intentions; resolve one first`);
    const item = { text: clean, t: this.now() };
    this.active.push(item);
    this._save();
    return item;
  }
  resolve(number, outcome, note = '') {
    const idx = number - 1;
    const item = this.active[idx];
    if (!item) throw new Error(`no intention numbered ${number}`);
    this.active.splice(idx, 1);
    const done = { ...item, outcome, note: String(note).slice(0, 300), resolvedAt: this.now() };
    this.resolved.push(done);
    this._save();
    return done;
  }
  render(ago) {
    if (!this.active.length) return 'None. You have not set any.';
    return this.active.map((it, i) => `${i + 1}. ${it.text} (set ${ago(this.now() - it.t)})`).join('\n');
  }
}
