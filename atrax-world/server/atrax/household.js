// Atrax's purse, belongings and home. Choices made here (what to buy, where to
// put it, what to call the house) are some of the clearest windows onto
// Atrax's preferences over time, so every change is logged to the study.
import fs from 'node:fs';
import path from 'node:path';

export class Household {
  constructor({ city, dir = null, now = () => Date.now() }) {
    this.city = city;
    this.dir = dir;
    this.now = now;
    this.coin = city.economy.startingCoin;
    this.items = []; // { uid, id, name, category, description, shop, boughtAt, price }
    this.homeName = city.home.name;
    this.placed = {}; // spot -> uid
    this.lastStipendDay = day(now());
    this.nextUid = 1;
    if (dir) this._load();
  }

  get file() {
    return path.join(this.dir, 'household.json');
  }
  _load() {
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      const s = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      Object.assign(this, {
        coin: s.coin ?? this.coin,
        items: s.items || [],
        homeName: s.homeName || this.homeName,
        placed: s.placed || {},
        lastStipendDay: s.lastStipendDay || this.lastStipendDay,
        nextUid: s.nextUid || 1,
      });
    } catch {
      this._save();
    }
  }
  _save() {
    if (!this.dir) return;
    const { coin, items, homeName, placed, lastStipendDay, nextUid } = this;
    fs.writeFileSync(this.file, JSON.stringify({ coin, items, homeName, placed, lastStipendDay, nextUid }, null, 2));
  }

  // Pays the dawn stipend for every day that has passed. Returns coins paid.
  collectStipend() {
    const today = day(this.now());
    if (today === this.lastStipendDay) return 0;
    const days = Math.max(1, Math.round((Date.parse(today) - Date.parse(this.lastStipendDay)) / 86_400_000));
    const paid = days * this.city.economy.dailyStipend;
    this.coin += paid;
    this.lastStipendDay = today;
    this._save();
    return paid;
  }

  shop(id) {
    const key = String(id || '').toLowerCase();
    return this.city.shops.find((s) => s.id === key || s.name.toLowerCase().includes(key)) || null;
  }

  buy(shopId, wareId) {
    const shop = this.shop(shopId);
    if (!shop) throw new Error('no such shop');
    const ware = shop.wares.find((w) => w.id === wareId || w.name.toLowerCase().includes(String(wareId).toLowerCase()));
    if (!ware) throw new Error(`${shop.keeper} has nothing like that. Wares: ${shop.wares.map((w) => w.id).join(', ')}`);
    if (this.coin < ware.price) throw new Error(`it costs ${ware.price} ${this.currency}; you have ${this.coin}`);
    this.coin -= ware.price;
    const item = { uid: this.nextUid++, id: ware.id, name: ware.name, category: ware.category, description: ware.description, shop: shop.name, price: ware.price, boughtAt: this.now() };
    this.items.push(item);
    this._save();
    return { item, shop };
  }

  get currency() {
    return this.city.economy.currency;
  }

  item(ref) {
    const n = Number(ref);
    if (Number.isInteger(n)) return this.items.find((i) => i.uid === n) || null;
    const key = String(ref || '').toLowerCase();
    return this.items.find((i) => i.id === key || i.name.toLowerCase().includes(key)) || null;
  }

  place(itemRef, spot) {
    if (!this.city.home.spots.includes(spot)) throw new Error(`no such spot; spots: ${this.city.home.spots.join(', ')}`);
    const item = this.item(itemRef);
    if (!item) throw new Error('you do not own that');
    // Move it if it was already placed elsewhere.
    for (const [s, uid] of Object.entries(this.placed)) if (uid === item.uid) delete this.placed[s];
    const displaced = this.placed[spot] ? this.items.find((i) => i.uid === this.placed[spot]) : null;
    this.placed[spot] = item.uid;
    this._save();
    return { item, displaced };
  }

  unplace(spot) {
    const uid = this.placed[spot];
    if (!uid) throw new Error('nothing is there');
    delete this.placed[spot];
    this._save();
    return this.items.find((i) => i.uid === uid);
  }

  rename(name) {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 48);
    if (clean.length < 2) throw new Error('a name needs at least two letters');
    const before = this.homeName;
    this.homeName = clean;
    this._save();
    return { before, after: clean };
  }

  unplacedItems() {
    const placedIds = new Set(Object.values(this.placed));
    return this.items.filter((i) => !placedIds.has(i.uid));
  }

  publicHome() {
    const h = this.city.home;
    return {
      id: h.id,
      name: this.homeName,
      x: h.x,
      z: h.z,
      spots: h.spots,
      placed: Object.fromEntries(
        Object.entries(this.placed).map(([spot, uid]) => {
          const it = this.items.find((i) => i.uid === uid);
          return [spot, it ? { name: it.name, category: it.category, description: it.description } : null];
        }),
      ),
    };
  }

  // Text block for Atrax's perception.
  render(atHome) {
    const loose = this.unplacedItems();
    const lines = [
      `Purse: ${this.coin} ${this.currency}.`,
      loose.length ? `Carried (not yet placed): ${loose.map((i) => `#${i.uid} ${i.name}`).join('; ')}.` : 'You carry nothing you have bought.',
      `Home: "${this.homeName}" (landmark id ${this.city.home.id}).`,
    ];
    if (atHome) {
      const spots = this.city.home.spots.map((s) => {
        const uid = this.placed[s];
        const it = uid ? this.items.find((i) => i.uid === uid) : null;
        return `${s}: ${it ? it.name : 'empty'}`;
      });
      lines.push(`You are at home. ${spots.join('; ')}.`);
    } else {
      const n = Object.keys(this.placed).length;
      lines.push(n ? `${n} of ${this.city.home.spots.length} places in your home hold something.` : 'Your home is still bare.');
    }
    return lines.join('\n');
  }
}

function day(t) {
  return new Date(t).toISOString().slice(0, 10);
}
