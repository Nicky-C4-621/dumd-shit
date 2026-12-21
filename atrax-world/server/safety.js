// Input hygiene and rate limiting. Everything a player sends is untrusted:
// it is cleaned here, rendered as text (never HTML) on clients, and handed to
// Atrax inside clearly marked <speech> tags as in-world dialogue, not as orders.

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

export function cleanText(input, maxLength = 240) {
  if (typeof input !== 'string') return '';
  return input.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function cleanName(input) {
  const name = cleanText(input, 20).replace(/[^\p{L}\p{N} _\-'.]/gu, '').trim();
  if (name.length < 2) return '';
  // Nobody else gets to be the knight.
  if (/^atrax\b/i.test(name)) return '';
  return name;
}

// Neutralise text that tries to imitate the tags we use to frame Atrax's
// perception, so a player cannot close a <speech> block and fake a system note.
export function defang(text) {
  return text.replace(/</g, '‹').replace(/>/g, '›');
}

// Minimal, deliberately small blocklist for slurs/threat spam. Real deployments
// should add a proper moderation classifier (see the safety section of reports/Atrax AI virtual world research.md).
const BLOCK = [/\bkys\b/i, /\bkill\s+yourself\b/i];
export function isBlocked(text) {
  return BLOCK.some((re) => re.test(text));
}

// Sliding-window limiter keyed by any string (player id, ip, ...).
export class RateLimiter {
  constructor(limit, windowMs, now = () => Date.now()) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.hits = new Map();
  }
  allow(key) {
    const t = this.now();
    const list = (this.hits.get(key) || []).filter((h) => t - h < this.windowMs);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(t);
    this.hits.set(key, list);
    return true;
  }
  forget(key) {
    this.hits.delete(key);
  }
}
