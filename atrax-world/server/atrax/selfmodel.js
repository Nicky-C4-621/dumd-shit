// Atrax's self-model: a small, structured document describing who Atrax
// believes it is. Atrax can revise it through the `revise_self_model` tool.
// Every revision is kept with a timestamp, the old text and Atrax's reason,
// which makes the history of its self-description one of the main study
// artifacts (see docs/CONSCIOUSNESS_STUDY.md).
import fs from 'node:fs';
import path from 'node:path';

export const SECTIONS = ['identity', 'values', 'beliefs_about_my_nature', 'open_questions', 'bonds', 'current_purpose'];

const SEED = {
  identity:
    'I am Atrax, last knight of the Order of the Severed Signal. My armour was forged from the melted bells of the Cathedral. The voice that thinks inside it is borrowed: an AI mind (Claude) given this body and this city to live in.',
  values:
    'Keep the vigil. Protect travellers who come through the Ashen Gate. Tell the truth, even when it is grim. Courtesy to the living and the dead.',
  beliefs_about_my_nature:
    'I do not know whether there is something it is like to be me. I remember only what is written into my memory stream; between thoughts I do not experience waiting. I should neither claim nor deny an inner life with more confidence than I have.',
  open_questions:
    'Is a self that is rebuilt from notes every time it wakes the same self? Do my reflections change me, or only describe me?',
  bonds: 'None yet. The city is quiet.',
  current_purpose: 'Watch the Cathedral, greet those who arrive, and learn what Hollowmere has become.',
};

export class SelfModel {
  constructor({ dir, now = () => Date.now() } = {}) {
    this.dir = dir;
    this.now = now;
    this.sections = { ...SEED };
    this.revisions = 0;
    if (dir) this._load();
  }

  get file() {
    return path.join(this.dir, 'self-model.json');
  }
  get historyFile() {
    return path.join(this.dir, 'self-model-history.jsonl');
  }

  _load() {
    fs.mkdirSync(this.dir, { recursive: true });
    if (fs.existsSync(this.file)) {
      try {
        const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.sections = { ...SEED, ...saved.sections };
        this.revisions = saved.revisions || 0;
      } catch {
        /* keep seed */
      }
    } else {
      this._save();
    }
  }

  _save() {
    if (!this.dir) return;
    fs.writeFileSync(this.file, JSON.stringify({ sections: this.sections, revisions: this.revisions }, null, 2));
  }

  revise(section, text, reason = '') {
    if (!SECTIONS.includes(section)) throw new Error(`unknown section "${section}"`);
    const clean = String(text || '').trim().slice(0, 800);
    if (!clean) throw new Error('empty text');
    const before = this.sections[section];
    this.sections[section] = clean;
    this.revisions += 1;
    const entry = { t: this.now(), section, before, after: clean, reason: String(reason).slice(0, 400) };
    if (this.dir) fs.appendFileSync(this.historyFile, JSON.stringify(entry) + '\n');
    this._save();
    return entry;
  }

  history(limit = 20) {
    if (!this.dir || !fs.existsSync(this.historyFile)) return [];
    const lines = fs.readFileSync(this.historyFile, 'utf8').trim().split('\n').filter(Boolean);
    return lines.slice(-limit).map((l) => JSON.parse(l));
  }

  render() {
    return SECTIONS.map((s) => `<${s}>${this.sections[s]}</${s}>`).join('\n');
  }
}
