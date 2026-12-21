// The study log: one JSON line per "moment" Atrax lives through, with what it
// perceived, its summarized reasoning, its private inner voice, the actions it
// took, and token usage. Files are data/study/YYYY-MM-DD.jsonl, easy to load
// into a notebook. See docs/CONSCIOUSNESS_STUDY.md for what to look for.
import fs from 'node:fs';
import path from 'node:path';

export class StudyLog {
  constructor({ dir = null, now = () => Date.now(), keep = 60 } = {}) {
    this.dir = dir;
    this.now = now;
    this.keep = keep;
    this.recentEntries = [];
    if (dir) fs.mkdirSync(dir, { recursive: true });
  }

  write(entry) {
    const t = this.now();
    const full = { t, iso: new Date(t).toISOString(), ...entry };
    this.recentEntries.push(full);
    if (this.recentEntries.length > this.keep) this.recentEntries.shift();
    if (this.dir) {
      const file = path.join(this.dir, `${full.iso.slice(0, 10)}.jsonl`);
      fs.appendFileSync(file, JSON.stringify(full) + '\n');
    }
    return full;
  }

  recent(n = 20) {
    return this.recentEntries.slice(-n);
  }
}
