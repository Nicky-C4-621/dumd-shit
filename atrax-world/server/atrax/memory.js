// Atrax's long-term memory: an append-only "memory stream" in the style of
// Generative Agents (Park et al., 2023). Every observation, conversation,
// reflection and note is a record. Retrieval scores each record by
//   recency   0.995 ^ hours since it was last recalled
//   importance 1..10, assigned when the memory is written
//   relevance  BM25 match against the current situation
// each min-max normalised, then summed. No embeddings service is needed:
// lexical BM25 is strong for small stores and fully inspectable for the study.
import fs from 'node:fs';
import path from 'node:path';

const STOP = new Set(
  'a an and are as at be been but by for from had has have he her his i if in into is it its me my no not of on or our she so than that the their them then there these they this to too us was we were what when where which who why will with you your yours im ive id dont do does did can could would should just also very about'.split(
    ' ',
  ),
);

export function tokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/(ing|ed|es|s)$/u, (m) => (w.length - m.length >= 3 ? '' : m)));
}

export class MemoryStream {
  constructor({ dir, now = () => Date.now() } = {}) {
    this.dir = dir;
    this.now = now;
    this.records = [];
    this.byId = new Map();
    this.docFreq = new Map();
    this.totalLen = 0;
    this.nextId = 1;
    this.importanceSinceReflection = 0;
    this.lastReflectionAt = 0;
    this._accessDirty = false;
    if (dir) this._load();
  }

  get file() {
    return path.join(this.dir, 'memories.jsonl');
  }
  get metaFile() {
    return path.join(this.dir, 'memory-meta.json');
  }

  _load() {
    fs.mkdirSync(this.dir, { recursive: true });
    if (fs.existsSync(this.file)) {
      for (const line of fs.readFileSync(this.file, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
          this._index(JSON.parse(line));
        } catch {
          /* skip a torn line rather than lose the whole stream */
        }
      }
    }
    if (fs.existsSync(this.metaFile)) {
      try {
        const meta = JSON.parse(fs.readFileSync(this.metaFile, 'utf8'));
        this.importanceSinceReflection = meta.importanceSinceReflection || 0;
        this.lastReflectionAt = meta.lastReflectionAt || 0;
        for (const [id, t] of Object.entries(meta.lastAccess || {})) {
          const r = this.byId.get(Number(id));
          if (r) r.lastAccess = t;
        }
      } catch {
        /* meta is a cache; safe to lose */
      }
    }
  }

  _index(rec) {
    rec.tokens = tokenize(rec.text);
    rec.lastAccess = rec.lastAccess || rec.t;
    this.records.push(rec);
    this.byId.set(rec.id, rec);
    this.nextId = Math.max(this.nextId, rec.id + 1);
    this.totalLen += rec.tokens.length;
    for (const tok of new Set(rec.tokens)) this.docFreq.set(tok, (this.docFreq.get(tok) || 0) + 1);
  }

  add({ kind = 'observation', text, importance = 3, who = [], location = null, sources = [] }) {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const rec = {
      id: this.nextId++,
      t: this.now(),
      kind,
      text: clean.slice(0, 1200),
      importance: Math.max(1, Math.min(10, Math.round(importance))),
      who,
      location,
      sources,
    };
    this._index(rec);
    if (kind !== 'reflection') this.importanceSinceReflection += rec.importance;
    if (this.dir) {
      const { tokens, lastAccess, ...stored } = rec;
      fs.appendFileSync(this.file, JSON.stringify(stored) + '\n');
      this.saveMeta();
    }
    return rec;
  }

  get(id) {
    return this.byId.get(id) || null;
  }

  recent(n = 20, kinds = null) {
    const out = [];
    for (let i = this.records.length - 1; i >= 0 && out.length < n; i--) {
      const r = this.records[i];
      if (!kinds || kinds.includes(r.kind)) out.push(r);
    }
    return out.reverse();
  }

  _bm25(queryTokens, rec, k1 = 1.2, b = 0.75) {
    if (!queryTokens.length || !rec.tokens.length) return 0;
    const N = this.records.length;
    const avg = this.totalLen / Math.max(1, N);
    const tf = new Map();
    for (const t of rec.tokens) tf.set(t, (tf.get(t) || 0) + 1);
    let score = 0;
    for (const q of new Set(queryTokens)) {
      const f = tf.get(q);
      if (!f) continue;
      const df = this.docFreq.get(q) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * rec.tokens.length) / avg)));
    }
    return score;
  }

  // Returns the k most useful memories for the situation described by `query`.
  // Default weights follow the released Generative Agents code (recency 0.5,
  // importance 2, relevance 3); the paper itself describes equal weights.
  retrieve(query, k = 12, { kinds = null, weights = { recency: 0.5, importance: 2, relevance: 3 }, touch = true } = {}) {
    const now = this.now();
    const q = tokenize(query);
    const pool = kinds ? this.records.filter((r) => kinds.includes(r.kind)) : this.records;
    if (!pool.length) return [];
    const raw = pool.map((r) => ({
      r,
      recency: Math.pow(0.995, (now - r.lastAccess) / 3_600_000),
      importance: r.importance / 10,
      relevance: this._bm25(q, r),
    }));
    const norm = (key) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const x of raw) {
        lo = Math.min(lo, x[key]);
        hi = Math.max(hi, x[key]);
      }
      const span = hi - lo;
      for (const x of raw) x[key + 'N'] = span > 1e-9 ? (x[key] - lo) / span : x[key] > 0 ? 1 : 0;
    };
    norm('recency');
    norm('importance');
    norm('relevance');
    for (const x of raw) {
      x.score =
        weights.recency * x.recencyN + weights.importance * x.importanceN + weights.relevance * x.relevanceN;
    }
    raw.sort((a, b) => b.score - a.score);
    const top = raw.slice(0, k).map((x) => x.r);
    if (touch) {
      for (const r of top) r.lastAccess = now;
      this._accessDirty = true;
      this.saveMeta();
    }
    // Present oldest first so the story reads in order.
    return top.sort((a, b) => a.t - b.t);
  }

  markReflected() {
    this.importanceSinceReflection = 0;
    this.lastReflectionAt = this.now();
    this.saveMeta();
  }

  saveMeta() {
    if (!this.dir) return;
    clearTimeout(this._metaTimer);
    this._metaTimer = setTimeout(() => this.flushMeta(), 500);
    this._metaTimer.unref?.();
  }

  flushMeta() {
    if (!this.dir) return;
    const lastAccess = {};
    for (const r of this.records) if (r.lastAccess !== r.t) lastAccess[r.id] = r.lastAccess;
    fs.writeFileSync(
      this.metaFile,
      JSON.stringify({
        importanceSinceReflection: this.importanceSinceReflection,
        lastReflectionAt: this.lastReflectionAt,
        lastAccess,
      }),
    );
  }

  stats() {
    const byKind = {};
    for (const r of this.records) byKind[r.kind] = (byKind[r.kind] || 0) + 1;
    return { total: this.records.length, byKind, importanceSinceReflection: this.importanceSinceReflection };
  }
}

export function formatMemory(rec, now = Date.now()) {
  return `[#${rec.id} · ${rec.kind} · ${ago(now - rec.t)} · importance ${rec.importance}] ${rec.text}`;
}

export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return 'just now';
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
