// Atrax's mind loop: decides WHEN Atrax wakes, assembles WHAT it perceives,
// runs one "moment" through a brain (Claude, or the scripted dormant brain),
// carries out its actions in the world, and records everything.
//
//   world events ──► triggers ──► perception ──► brain ──► tools ──► world
//                                    ▲                        │
//                     memory stream ◄┴── observations, notes ◄┘
//                     self-model, reflections (periodic)
import crypto from 'node:crypto';
import { cleanText, defang, RateLimiter } from '../safety.js';
import { bearing } from '../world.js';
import { formatMemory, ago } from './memory.js';
import { SECTIONS } from './selfmodel.js';

export class Mind {
  constructor({ world, config, memory, selfModel, study, budget, brain, dormant, intentions, household = null, extraTools = [], now = () => Date.now() }) {
    this.world = world;
    this.cfg = config.atrax;
    this.chatCfg = config.chat;
    this.memory = memory;
    this.selfModel = selfModel;
    this.intentions = intentions;
    this.household = household;
    this.study = study;
    this.budget = budget;
    this.brain = brain; // ClaudeBrain or null
    this.dormant = dormant;
    this.extraTools = extraTools; // [{ definition, handler }]
    this.now = now;
    // How far Atrax hears ordinary speech (its name carries anywhere) and sees.
    // Senses come from the world content (content/world.json "atrax").
    this.hearingRadius = this.cfg.hearingRadius ?? world.content?.atrax?.hearingRadius ?? 26;
    this.sightRadius = this.cfg.sightRadius ?? world.content?.atrax?.sightRadius ?? 45;

    this.busy = false;
    this.queue = [];
    this.speechBuffer = [];
    this.speechTimer = null;
    this.lastGreet = new Map();
    this.lastMoment = now();
    this.lastPlayerActivity = 0;
    this.triggerLimiter = new RateLimiter(this.chatCfg.atraxPerPlayerPerMinute, 60_000, now);
    // Self-directed moments (reverie, arriving somewhere) are capped per hour so
    // that roaming stays affordable; visitor-driven moments have their own limits.
    this.autonomyLimiter = new RateLimiter(this.cfg.autonomousPerHour, 3_600_000, now);
    this.strikes = new Map();
    this.breaker = { until: 0, backoffMs: 60_000, reason: '' };
    this.perceptionAsSystem = this.cfg.perceptionAsSystem !== false;
    this.observers = new Set(); // callbacks receiving mind updates
    this.momentCount = 0;

    this._wire();
  }

  // ---------------------------------------------------------------- wiring
  _wire() {
    const ev = this.world.events;
    ev.on('playerJoin', (p) => this._onJoin(p));
    ev.on('playerLeave', (p) => {
      this.memory.add({ kind: 'observation', text: `${p.name} left Hollowmere.`, importance: 2, who: [p.name] });
    });
    ev.on('speech', (s) => this._onSpeech(s));
    ev.on('worldEvent', (e) => this._onWorldEvent(e));
    ev.on('tick', () => this._onTick());
    ev.on('atraxArrived', (dest) => this._onArrived(dest));
  }

  get activeBrainKind() {
    return this._chooseBrain().kind;
  }

  _chooseBrain() {
    if (!this.brain) return this.dormant;
    if (this.now() < this.breaker.until) return this.dormant;
    if (this.budget.check()) return this.dormant;
    return this.brain;
  }

  _onJoin(p) {
    const seenBefore = this.memory.records.some((r) => r.who?.includes(p.name));
    this.memory.add({
      kind: 'observation',
      text: seenBefore
        ? `${p.name} returned to Hollowmere through the Ashen Gate.`
        : `A traveller I have never met, calling themselves ${p.name}, came through the Ashen Gate.`,
      importance: seenBefore ? 3 : 5,
      who: [p.name],
      location: 'ashen_gate',
    });
    this.lastPlayerActivity = this.now();
  }

  _onSpeech({ player, text, distToAtrax, mentionsAtrax }) {
    this.lastPlayerActivity = this.now();
    const hears = distToAtrax <= this.hearingRadius || mentionsAtrax;
    if (!hears) return;
    const far = distToAtrax > this.hearingRadius;
    this.memory.add({
      kind: 'dialogue',
      text: far
        ? `From far off, ${player.name} called my name: "${text}"`
        : `${player.name} said: "${text}"`,
      importance: mentionsAtrax ? 4 : 3,
      who: [player.name],
      location: this.world.nearestLandmark(player.x, player.z).landmark?.id ?? null,
    });
    if (this._ignored(player)) return;
    // A player flooding Atrax still gets remembered, but cannot force new thoughts.
    if (!this.triggerLimiter.allow(player.id)) return;
    this.speechBuffer.push({ id: player.id, name: player.name, text, distance: Math.round(distToAtrax), far, mentionsAtrax, at: this.now() });
    clearTimeout(this.speechTimer);
    // Wait briefly so a burst of lines becomes one moment instead of many.
    this.speechTimer = setTimeout(() => this._flushSpeech(), this.cfg.speechDebounceMs);
    this.speechTimer.unref?.();
  }

  _flushSpeech() {
    if (!this.speechBuffer.length) return;
    const lines = this.speechBuffer.splice(0);
    this.enqueue({ kind: 'speech', lines, speakers: [...new Set(lines.map((l) => l.name))], playerId: lines[0].id });
  }

  _onWorldEvent(e) {
    const near =
      e.x === null || e.z === null || e.radius === null
        ? true
        : Math.hypot(e.x - this.world.atrax.x, e.z - this.world.atrax.z) <= e.radius;
    if (!near) return;
    this.memory.add({ kind: 'event', text: e.text, importance: e.importance });
    if (e.importance >= 5) this.enqueue({ kind: 'event', event: e });
  }

  _onTick() {
    const t = this.now();
    // Greet visitors who come close, once per cooldown window.
    for (const p of this.world.players.values()) {
      const d = Math.hypot(p.x - this.world.atrax.x, p.z - this.world.atrax.z);
      if (d > 12) continue;
      const last = this.lastGreet.get(p.name) || 0;
      if (t - last < this.cfg.greetCooldownMs) continue;
      this.lastGreet.set(p.name, t);
      this.enqueue({ kind: 'greet', player: { id: p.id, name: p.name }, playerId: p.id });
    }
    // Reverie: if nothing has happened for a while, Atrax thinks on its own.
    const anyone = this.world.players.size > 0;
    const minutes = anyone ? this.cfg.reverieMinutesWithPlayers : this.cfg.reverieMinutesAlone;
    if (minutes > 0 && !this.busy && !this.queue.length && t - this.lastMoment > minutes * 60_000) {
      this.lastMoment = t; // even if capped, wait another interval before trying again
      if (this.autonomyLimiter.allow('reverie')) this.enqueue({ kind: 'reverie' });
    }
  }

  _onArrived(dest) {
    const place = dest.landmark?.name || dest.label;
    this.memory.add({ kind: 'observation', text: `I arrived at ${place}.`, importance: 2, location: dest.landmark?.id ?? null });
    // Experiencing the place you walked to is the point of roaming, but within the hourly cap.
    if (this.now() - this.lastMoment < 20_000) return;
    if (!this.autonomyLimiter.allow('arrive')) return;
    this.enqueue({ kind: 'arrived', place });
  }

  _ignored(player) {
    const s = this.strikes.get(player.name);
    return !!(s && s.count >= 3 && this.now() - s.last < 30 * 60_000);
  }

  addStrike(playerName) {
    const s = this.strikes.get(playerName) || { count: 0, last: 0 };
    s.count += 1;
    s.last = this.now();
    this.strikes.set(playerName, s);
  }

  // ---------------------------------------------------------------- queue
  enqueue(trigger) {
    if (trigger.kind === 'speech') {
      const pending = this.queue.find((q) => q.kind === 'speech');
      if (pending) {
        pending.lines.push(...trigger.lines);
        pending.speakers = [...new Set([...pending.speakers, ...trigger.speakers])];
        return;
      }
    }
    if ((trigger.kind === 'reverie' || trigger.kind === 'arrived') && this.queue.length) return;
    // Speech outranks everything else; keep the queue short.
    if (trigger.kind === 'speech') this.queue.unshift(trigger);
    else this.queue.push(trigger);
    if (this.queue.length > 6) this.queue.length = 6;
    this._pump();
  }

  async _pump() {
    if (this.busy) return;
    const trigger = this.queue.shift();
    if (!trigger) return;
    this.busy = true;
    try {
      await this.moment(trigger);
      if (this.memory.importanceSinceReflection >= this.cfg.reflectionThreshold) await this.reflect();
    } catch (err) {
      console.error('[atrax] moment failed:', err);
    } finally {
      this.busy = false;
      if (this.queue.length) setImmediate(() => this._pump());
    }
  }

  // Wait until the queue is drained (used by tests and graceful shutdown).
  async idle() {
    clearTimeout(this.speechTimer);
    this._flushSpeech();
    while (this.busy || this.queue.length) {
      if (!this.busy) this._pump();
      await new Promise((r) => setTimeout(r, 5));
    }
  }

  // ---------------------------------------------------------------- one moment
  async moment(trigger) {
    const started = this.now();
    this.lastMoment = started;
    this.momentCount += 1;
    const paid = this.household?.collectStipend() || 0;
    if (paid) this.memory.add({ kind: 'event', text: `${paid} ${this.household.currency} arrived from the Cathedral's tithe-box at dawn.`, importance: 2 });
    let brain = this._chooseBrain();
    const { userTurn, facts, query } = this.perceive(trigger);
    this.world.setAtraxStatus('thinking', brain.kind);

    const effort = this.cfg.effortChat;
    const executeTool = (name, input) => this.executeTool(name, input, trigger);
    let trace;
    let error = null;
    try {
      if (brain.kind === 'claude') {
        this.budget.noteCall();
        trace = await this._thinkWithClaude({ userTurn, facts, effort, executeTool, trigger });
        this.breaker.backoffMs = 60_000;
      } else {
        trace = await brain.think({ trigger, executeTool });
      }
    } catch (err) {
      error = describeError(err);
      this._trip(err);
      console.error('[atrax] brain error, falling back to dormant:', error);
      brain = this.dormant;
      trace = await this.dormant.think({ trigger, executeTool });
    }

    let cost = 0;
    if (trace.usage) cost = this.budget.record(trace.usage);
    if (trace.refusal) {
      // The model declined; stay in character without speaking for it.
      this.world.atraxEmote('stand_vigil');
    }
    for (const thought of trace.innerVoice || []) {
      if (brain.kind === 'claude') this.memory.add({ kind: 'inner', text: `(I thought) ${thought}`, importance: 2 });
    }
    this.world.setAtraxStatus(this.world.atrax.target ? 'walking' : 'idle', brain.kind);

    const entry = this.study.write({
      type: 'moment',
      n: this.momentCount,
      trigger: summarizeTrigger(trigger),
      brain: brain.kind,
      model: trace.model,
      promptVersion: brain.promptVersion ?? null,
      effort: brain.kind === 'claude' ? effort : null,
      perception: { user: userTurn, facts },
      retrievalQuery: query,
      thoughts: trace.thoughts,
      innerVoice: trace.innerVoice,
      actions: trace.actions,
      fallbacks: trace.fallbacks,
      refusal: trace.refusal || null,
      stopReason: trace.stopReason,
      usage: trace.usage,
      costUsd: Number(cost.toFixed(5)),
      latencyMs: this.now() - started,
      error,
    });
    this._notify({ t: 'mind', entry: publicEntry(entry) });
    return entry;
  }

  async _thinkWithClaude({ userTurn, facts, effort, executeTool, trigger }) {
    const metadata = trigger.playerId ? { user_id: hashId(trigger.playerId) } : undefined;
    const asSystem = this.perceptionAsSystem;
    const perception = asSystem
      ? [
          { role: 'user', content: userTurn },
          { role: 'system', content: facts },
        ]
      : `${facts}\n\n${userTurn}`;
    try {
      return await this.brain.think({ perception, effort, executeTool, metadata });
    } catch (err) {
      // If this model/platform rejects mid-conversation system messages, fall
      // back to a single user turn once and remember the choice.
      if (asSystem && err?.status === 400 && /system/i.test(String(err?.message))) {
        this.perceptionAsSystem = false;
        return await this.brain.think({ perception: `${facts}\n\n${userTurn}`, effort, executeTool, metadata });
      }
      throw err;
    }
  }

  _trip(err) {
    const status = err?.status;
    const spendCap = /enforced_spend_limit|spend limit/i.test(String(err?.message || ''));
    const wait = spendCap ? 6 * 3600_000 : status === 401 || status === 403 ? 30 * 60_000 : this.breaker.backoffMs;
    this.breaker.until = this.now() + wait;
    this.breaker.reason = spendCap ? 'API spend limit reached' : `API error ${status ?? ''}`.trim();
    this.breaker.backoffMs = Math.min(this.breaker.backoffMs * 2, 30 * 60_000);
  }

  // ---------------------------------------------------------------- perception
  // Returns the two halves of a perception: what visitors said (untrusted,
  // goes in the user turn) and the world's facts (trusted, sent as an
  // operator/system message that visitors cannot forge).
  perceive(trigger) {
    const w = this.world;
    const a = w.atrax;
    const t = this.now();
    const here = w.describePosition(a.x, a.z);

    const nearby = [];
    const elsewhere = [];
    for (const p of w.players.values()) {
      const d = Math.hypot(p.x - a.x, p.z - a.z);
      const known = this.memory.records.filter((r) => r.who?.includes(p.name) && r.kind === 'dialogue').length;
      const desc = `${p.name}, ${Math.round(d)}m ${bearing(a, p)}, ${w.describePosition(p.x, p.z)}; arrived ${ago(t - p.joinedAt)}; ${known ? `you have exchanged ${known} lines with them before` : 'no conversation with them on record'}`;
      if (d <= this.sightRadius) nearby.push(desc);
      else elsewhere.push(`${p.name} (${w.describePosition(p.x, p.z)})`);
    }
    const places = w.landmarks
      .map((l) => ({ l, d: Math.hypot(l.x - a.x, l.z - a.z) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, 4)
      .map(({ l, d }) => `${l.name} [${l.id}], ${Math.round(d)}m ${bearing(a, l)}`);

    // Recent conversation, so each fresh request still follows the thread.
    const convoWindow = 10 * 60_000;
    const convo = this.memory
      .recent(14, ['dialogue', 'said'])
      .filter((r) => t - r.t < convoWindow)
      .map((r) => `- (${ago(t - r.t)}) ${r.text}`);
    const convoIds = new Set(this.memory.recent(14, ['dialogue', 'said']).map((r) => r.id));

    const heardText = trigger.kind === 'speech' ? trigger.lines.map((l) => `${l.name} ${l.text}`).join(' ') : '';
    const query = [heardText, ...(trigger.speakers || []), trigger.player?.name || '', here, trigger.place || '', trigger.event?.text || '', trigger.kind === 'reverie' ? 'myself intention wonder purpose' : '']
      .join(' ')
      .trim();
    const memories = this.memory
      .retrieve(query || 'Hollowmere', this.cfg.retrievalTopK)
      .filter((r) => !convoIds.has(r.id))
      .map((r) => formatMemory(r, t));

    const situation = {
      speech: 'Visitors spoke and you heard them. Respond if it calls for it.',
      greet: `${trigger.player?.name} has come within a few paces of you.`,
      event: `Something happened in the world: ${trigger.event?.text}`,
      arrived: `You have arrived at ${trigger.place}.`,
      reverie: this.world.players.size
        ? 'A lull. Nobody needs anything from you this moment. Do whatever you like: think, wander, look around, keep watch.'
        : 'Hollowmere is empty of visitors. The time is yours. Wander, look closely at things, remember, write, or simply keep watch.',
    }[trigger.kind];

    const facts = [
      '<perception>',
      `<moment trigger="${trigger.kind}" time="${new Date(t).toUTCString()}" weather="${w.weather}" brain_moments_lived="${this.momentCount}"/>`,
      `<you>You are ${here} (x ${Math.round(a.x)}, z ${Math.round(a.z)}). ${a.target ? `You are walking toward ${a.target.label}.` : 'You are standing still.'}</you>`,
      `<visitors_nearby>${nearby.length ? '\n' + nearby.map((n) => `- ${n}`).join('\n') + '\n' : 'None.'}</visitors_nearby>`,
      `<visitors_elsewhere>${elsewhere.length ? elsewhere.join('; ') : 'None.'}</visitors_elsewhere>`,
      `<places_nearby>${places.join('; ')}</places_nearby>`,
      `<recent_conversation>${convo.length ? '\n' + convo.map(defang).join('\n') + '\n' : 'None in the last ten minutes.'}</recent_conversation>`,
      `<memories note="retrieved by relevance, importance and recency">${memories.length ? '\n' + memories.map(defang).join('\n') + '\n' : 'None yet.'}</memories>`,
      `<self_model sections="${SECTIONS.join(',')}">\n${this.selfModel.render()}\n</self_model>`,
      `<your_intentions>\n${defang(this.intentions.render(ago))}\n</your_intentions>`,
      ...(this.household ? [`<belongings_and_home>\n${defang(this.household.render(this._atHome()))}\n</belongings_and_home>`] : []),
      `<situation>${situation}</situation>`,
      '</perception>',
    ].join('\n');

    let userTurn;
    if (trigger.kind === 'speech') {
      userTurn = [
        '<heard>',
        ...trigger.lines.map(
          (l) =>
            `<speech from="${defang(l.name)}" distance_m="${l.distance}"${l.far ? ' from_afar="true"' : ''}>${defang(l.text)}</speech>`,
        ),
        '</heard>',
      ].join('\n');
    } else {
      userTurn = '<heard>No one is speaking to you right now.</heard>';
    }
    return { userTurn, facts, query };
  }

  _atHome() {
    const h = this.household?.city.home;
    return !!h && Math.hypot(this.world.atrax.x - h.x, this.world.atrax.z - h.z) <= h.radius + 3;
  }

  _atShop(shop) {
    return Math.hypot(this.world.atrax.x - shop.x, this.world.atrax.z - shop.z) <= shop.radius + 4;
  }

  _homeChanged(change) {
    const lm = this.world.landmarks.find((l) => l.id === this.household.city.home.id);
    if (lm) lm.name = this.household.homeName;
    this.world.broadcast({ t: 'home', home: this.household.publicHome() });
    this.study.write({ type: 'home', ...change });
  }

  // ---------------------------------------------------------------- tools
  get toolDefinitions() {
    return this.extraTools.map((t) => t.definition);
  }

  async executeTool(name, input, trigger) {
    const w = this.world;
    switch (name) {
      case 'say': {
        const text = cleanText(input.text, 320);
        const res = w.atraxSays(text, input.to || '');
        if (!res.ok) return { content: `Your words did not carry: ${res.reason}.`, isError: true };
        this.memory.add({
          kind: 'said',
          text: input.to ? `I said to ${input.to}: "${text}"` : `I said aloud: "${text}"`,
          importance: 3,
          who: input.to ? [input.to] : trigger?.speakers || [],
        });
        return { content: 'Spoken aloud.' };
      }
      case 'move_to': {
        const dest = w.atraxMoveTo(input.target);
        if (!dest) {
          const ids = w.landmarks.map((l) => l.id).join(', ');
          const names = [...w.players.values()].map((p) => p.name).join(', ') || 'none';
          return { content: `No such place or person. Landmarks: ${ids}, home. Visitors: ${names}.`, isError: true };
        }
        const d = Math.round(Math.hypot(dest.x - w.atrax.x, dest.z - w.atrax.z));
        return { content: `You set off toward ${dest.label} (${d}m).` };
      }
      case 'emote':
        w.atraxEmote(input.kind);
        return { content: `You ${input.kind.replace(/_/g, ' ')}.` };
      case 'look_around': {
        const s = w.surroundings(w.atrax.x, w.atrax.z);
        const parts = [`You are ${w.describePosition(w.atrax.x, w.atrax.z)}. Weather: ${w.weather}.`];
        for (const d of s.details) parts.push(`${d.place}: ${d.items.join(' ')}`);
        for (const { c, d } of s.curiosities) {
          const first = w.markDiscovered(c.id);
          if (first) {
            this.memory.add({ kind: 'observation', text: `I discovered ${c.name}: ${c.description}`, importance: 6, location: c.id });
            this.study.write({ type: 'discovery', id: c.id, name: c.name });
          }
          parts.push(`${first ? 'NEW: ' : ''}${Math.round(d)}m ${bearing(w.atrax, c)}, ${c.name}. ${c.description}`);
        }
        for (const { i, d } of s.inscriptions) parts.push(`An inscription ${Math.round(d)}m away, left by ${i.author} ${ago(this.now() - i.t)}: "${defang(i.text)}"`);
        const near = [...w.players.values()].filter((p) => Math.hypot(p.x - w.atrax.x, p.z - w.atrax.z) < 20);
        parts.push(near.length ? `Near you: ${near.map((p) => p.name).join(', ')}.` : 'No visitors within twenty paces.');
        if (!s.details.length && !s.curiosities.length) parts.push('Wet stone, neon reflections, rain. Nothing here stands out; perhaps elsewhere.');
        return { content: parts.join('\n') };
      }
      case 'inscribe': {
        const res = w.addInscription(input.text, w.atrax.x, w.atrax.z, 'Atrax');
        if (!res.ok) return { content: `The inscription did not take: ${res.reason}.`, isError: true };
        this.memory.add({ kind: 'note', text: `I inscribed, ${w.describePosition(w.atrax.x, w.atrax.z)}: "${res.inscription.text}"`, importance: 5 });
        this.study.write({ type: 'inscription', ...res.inscription });
        return { content: 'The words are burned into the stone. They will remain.' };
      }
      case 'set_intention': {
        try {
          const it = this.intentions.add(input.intention);
          this.study.write({ type: 'intention_set', ...it });
          return { content: `Intention noted (#${this.intentions.active.length}).` };
        } catch (err) {
          return { content: err.message, isError: true };
        }
      }
      case 'resolve_intention': {
        try {
          const done = this.intentions.resolve(input.number, input.outcome, input.note);
          this.memory.add({ kind: 'note', text: `Intention ${done.outcome}: "${done.text}". ${done.note}`, importance: 4 });
          this.study.write({ type: 'intention_resolved', ...done });
          return { content: `Marked ${done.outcome}.` };
        } catch (err) {
          return { content: err.message, isError: true };
        }
      }
      case 'browse': {
        const hh = this.household;
        const shop = hh?.shop(input.shop);
        if (!shop) return { content: 'There is no such shop in the Ward of Lanterns.', isError: true };
        if (!this._atShop(shop)) return { content: `You are not at ${shop.name}. Walk there first (move_to ${shop.id}).`, isError: true };
        const greet = shop.greetings[Math.floor(Math.random() * shop.greetings.length)];
        const wares = shop.wares.map((wr) => `- ${wr.id}: ${wr.name}, ${wr.price} ${hh.currency}. ${wr.description}`).join('\n');
        this.world.worldEvent({ text: `Atrax steps into ${shop.name}. ${shop.keeper} looks up.`, importance: 1, x: shop.x, z: shop.z, radius: 30 });
        return { content: `${shop.name}. ${shop.description}\n${shop.keeper}, ${shop.keeperDescription}, says: "${greet}"\nWares:\n${wares}\nYour purse: ${hh.coin} ${hh.currency}.` };
      }
      case 'buy': {
        const hh = this.household;
        const shop = hh?.shop(input.shop);
        if (!shop) return { content: 'There is no such shop.', isError: true };
        if (!this._atShop(shop)) return { content: `You are not at ${shop.name}.`, isError: true };
        try {
          const { item } = hh.buy(shop.id, input.item);
          const bye = shop.farewells[Math.floor(Math.random() * shop.farewells.length)];
          this.memory.add({ kind: 'note', text: `I bought ${item.name} from ${shop.keeper} at ${shop.name} for ${item.price} ${hh.currency}.`, importance: 4 });
          this.study.write({ type: 'purchase', shop: shop.id, item: item.id, price: item.price, coinLeft: hh.coin });
          this.world.worldEvent({ text: `${shop.keeper} wraps ${item.name} for Atrax.`, importance: 1, x: shop.x, z: shop.z, radius: 30 });
          return { content: `You now own ${item.name} (#${item.uid}). ${shop.keeper}: "${bye}" Purse: ${hh.coin} ${hh.currency}.` };
        } catch (err) {
          return { content: err.message, isError: true };
        }
      }
      case 'furnish': {
        const hh = this.household;
        if (!hh) return { content: 'You have no home.', isError: true };
        if (!this._atHome()) return { content: 'You are not at home. Walk there first (move_to atrax_home).', isError: true };
        try {
          const { item, displaced } = hh.place(String(input.item).replace(/^#/, ''), input.spot);
          this.memory.add({ kind: 'note', text: `At home, I set ${item.name} on the ${input.spot}.`, importance: 3 });
          this._homeChanged({ action: 'furnish', item: item.id, spot: input.spot });
          return { content: `${item.name} now rests at the ${input.spot}.${displaced ? ` You take ${displaced.name} back into your keeping.` : ''}` };
        } catch (err) {
          return { content: err.message, isError: true };
        }
      }
      case 'clear_spot': {
        const hh = this.household;
        if (!hh || !this._atHome()) return { content: 'You are not at home.', isError: true };
        try {
          const item = hh.unplace(input.spot);
          this._homeChanged({ action: 'clear', item: item?.id, spot: input.spot });
          return { content: `You take ${item?.name ?? 'it'} back from the ${input.spot}.` };
        } catch (err) {
          return { content: err.message, isError: true };
        }
      }
      case 'name_home': {
        const hh = this.household;
        if (!hh) return { content: 'You have no home.', isError: true };
        try {
          const r = hh.rename(input.name);
          this.memory.add({ kind: 'note', text: `I named my house "${r.after}".`, importance: 6 });
          this._homeChanged({ action: 'rename', ...r });
          return { content: `The name "${r.after}" is carved over your door.` };
        } catch (err) {
          return { content: err.message, isError: true };
        }
      }
      case 'inspect': {
        const key = String(input.target || '').toLowerCase();
        const lm = w.landmarks.find((l) => l.id === key || l.name.toLowerCase().includes(key));
        if (lm) {
          const mem = this.memory.retrieve(`${lm.name} ${lm.id}`, 4, { touch: false }).map((r) => formatMemory(r, this.now()));
          return { content: `${lm.name}: ${lm.description} ${lm.lore}\nYour memories here:\n${mem.join('\n') || 'none'}` };
        }
        const p = w.findPlayerByName(input.target);
        if (p) {
          const mem = this.memory.records
            .filter((r) => r.who?.includes(p.name))
            .slice(-6)
            .map((r) => formatMemory(r, this.now()));
          const d = Math.round(Math.hypot(p.x - w.atrax.x, p.z - w.atrax.z));
          return {
            content: `${p.name}: a hooded traveller carrying a lantern that burns ${p.color}. ${d}m away, ${w.describePosition(p.x, p.z)}. Arrived ${ago(this.now() - p.joinedAt)}.\nWhat you remember of them:\n${mem.map(defang).join('\n') || 'nothing yet'}`,
          };
        }
        return { content: 'You see nothing by that name.', isError: true };
      }
      case 'recall': {
        const found = this.memory.retrieve(input.query, 6).map((r) => formatMemory(r, this.now()));
        return { content: found.length ? found.map(defang).join('\n') : 'Nothing comes back to you.' };
      }
      case 'remember': {
        const rec = this.memory.add({
          kind: 'note',
          text: input.note,
          importance: input.importance,
          who: (input.about || []).map((s) => cleanText(s, 20)).filter(Boolean),
        });
        return { content: rec ? `Remembered as #${rec.id}.` : 'Nothing to remember.', isError: !rec };
      }
      case 'revise_self_model': {
        const entry = this.selfModel.revise(input.section, input.text, input.reason);
        this.memory.add({
          kind: 'self',
          text: `I revised my self-model (${input.section}): "${entry.after}" Reason: ${entry.reason}`,
          importance: 7,
        });
        this.study.write({ type: 'self_revision', ...entry });
        this._notify({ t: 'self_model', sections: this.selfModel.sections, revision: entry });
        return { content: `Your self-model's "${input.section}" now reads as you wrote it.` };
      }
      default: {
        const extra = this.extraTools.find((t) => t.definition.name === name);
        if (extra) return await extra.handler(input, { world: w, mind: this, trigger });
        return { content: `Unknown action "${name}".`, isError: true };
      }
    }
  }

  // ---------------------------------------------------------------- reflection
  async reflect() {
    const brain = this._chooseBrain();
    this.memory.markReflected();
    if (brain.kind !== 'claude') return null;
    const t = this.now();
    const recent = this.memory.recent(60).filter((r) => r.kind !== 'inner');
    const prompt = [
      '<reflection_request>',
      'It is a quiet hour. Look back over these memories and draw out what matters: patterns, what you have learned about the people you met, about Hollowmere, and about yourself. Cite memory ids as sources. Be honest about uncertainty, especially about your own nature.',
      '<memories>',
      ...recent.map((r) => defang(formatMemory(r, t))),
      '</memories>',
      `<self_model>\n${this.selfModel.render()}\n</self_model>`,
      '</reflection_request>',
    ].join('\n');
    try {
      this.budget.noteCall();
      const out = await brain.reflect({ prompt, effort: this.cfg.effortReflect });
      const cost = out.usage ? this.budget.record(out.usage) : 0;
      const r = out.result;
      const stored = [];
      if (r) {
        for (const ins of r.insights) {
          stored.push(this.memory.add({ kind: 'reflection', text: ins.text, importance: ins.importance, sources: ins.source_ids }));
        }
        if (r.journal_entry) stored.push(this.memory.add({ kind: 'journal', text: r.journal_entry, importance: 5 }));
        if (r.self_observation) stored.push(this.memory.add({ kind: 'self', text: r.self_observation, importance: 6 }));
      }
      const entry = this.study.write({
        type: 'reflection',
        model: out.model,
        promptVersion: brain.promptVersion ?? null,
        thoughts: out.thoughts,
        result: r,
        refusal: !!out.refusal,
        usage: out.usage,
        costUsd: Number(cost.toFixed(5)),
        storedIds: stored.filter(Boolean).map((m) => m.id),
      });
      this._notify({ t: 'mind', entry: publicEntry(entry) });
      return entry;
    } catch (err) {
      this._trip(err);
      this.study.write({ type: 'reflection', error: describeError(err) });
      return null;
    }
  }

  // ---------------------------------------------------------------- observers
  onUpdate(fn) {
    this.observers.add(fn);
    return () => this.observers.delete(fn);
  }
  _notify(msg) {
    for (const fn of this.observers) {
      try {
        fn(msg);
      } catch {
        /* an observer failing must never stop the mind */
      }
    }
  }

  state() {
    return {
      t: 'mind_state',
      brain: this.activeBrainKind,
      configuredBrain: this.brain ? 'claude' : 'dormant',
      breaker: this.now() < this.breaker.until ? { reason: this.breaker.reason, until: this.breaker.until } : null,
      busy: this.busy,
      queue: this.queue.map((q) => q.kind),
      moments: this.momentCount,
      memory: this.memory.stats(),
      recentMemories: this.memory.recent(30).map((r) => ({ id: r.id, t: r.t, kind: r.kind, text: r.text, importance: r.importance })),
      reflections: this.memory.recent(12, ['reflection', 'journal', 'self']).map((r) => ({ id: r.id, t: r.t, kind: r.kind, text: r.text })),
      selfModel: this.selfModel.sections,
      selfModelHistory: this.selfModel.history(10),
      intentions: this.intentions.active,
      household: this.household ? { coin: this.household.coin, items: this.household.items, home: this.household.publicHome() } : null,
      inscriptions: this.world.inscriptions.slice(-10),
      discovered: this.world.discovered,
      budget: this.budget.snapshot(),
      recent: this.study.recent(12).map(publicEntry),
    };
  }
}

function summarizeTrigger(tr) {
  switch (tr.kind) {
    case 'speech':
      return { kind: 'speech', speakers: tr.speakers, lines: tr.lines.map((l) => `${l.name}: ${l.text}`) };
    case 'greet':
      return { kind: 'greet', player: tr.player?.name };
    case 'arrived':
      return { kind: 'arrived', place: tr.place };
    case 'event':
      return { kind: 'event', text: tr.event?.text };
    default:
      return { kind: tr.kind };
  }
}

// What observers see (the raw perception is in the study file; keep the wire light).
function publicEntry(e) {
  const { perception, ...rest } = e;
  return rest;
}

function hashId(id) {
  return crypto.createHash('sha256').update(`hollowmere:${id}`).digest('hex').slice(0, 32);
}

function describeError(err) {
  return { status: err?.status ?? null, name: err?.name ?? 'Error', message: String(err?.message || err).slice(0, 300) };
}
