// The Mind Observatory: renders Atrax's study data. All text goes through
// textContent (never innerHTML): visitors' words and the model's words are
// both untrusted as markup.
const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export class Observatory {
  constructor(send) {
    this.send = send;
    this.state = null;
    this.moments = [];
    this.allowed = false;
    $('obsClose').onclick = () => this.toggle(false);
    $('obsRefresh').onclick = () => this.send({ t: 'observe' });
    $('obsToggle').onclick = () => this.toggle();
  }

  setAllowed(v) {
    this.allowed = v;
    $('obsLocked').hidden = v;
    $('obsBody').hidden = !v;
  }

  toggle(force) {
    const panel = $('observatory');
    const show = force ?? panel.hidden;
    panel.hidden = !show;
    if (show && this.allowed) this.send({ t: 'observe' });
  }

  onState(s) {
    this.state = s;
    this.moments = s.recent || [];
    this.render();
  }

  onMind(entry) {
    this.moments.push(entry);
    if (this.moments.length > 30) this.moments.shift();
    this.renderMoments();
  }

  onSelfModel(sections) {
    if (this.state) {
      this.state.selfModel = sections;
      this.renderSelf();
    }
  }

  render() {
    const s = this.state;
    if (!s) return;
    const st = $('obsState');
    st.replaceChildren();
    const b = s.budget || {};
    const rows = [
      ['mind', s.brain === 'claude' ? 'Claude (awake)' : `dormant: scripted${s.breaker ? `, ${s.breaker.reason}` : s.configuredBrain === 'dormant' ? ', no API credentials' : ''}`],
      ['moments lived', String(s.moments)],
      ['memories', `${s.memory?.total ?? 0} (${Object.entries(s.memory?.byKind || {}).map(([k, v]) => `${k} ${v}`).join(', ')})`],
      ['until next reflection', `${Math.round(s.memory?.importanceSinceReflection ?? 0)} importance accumulated`],
      ['spent today', `$${(b.spentToday ?? 0).toFixed(3)} of $${b.dailyUsd ?? '?'}`],
      ['all-time', `$${(b.totals?.usd ?? 0).toFixed(3)} over ${b.totals?.calls ?? 0} calls`],
    ];
    if (s.household) rows.push(['purse', `${s.household.coin} · home: “${s.household.home?.name}” (${Object.keys(s.household.home?.placed || {}).length} things placed)`]);
    if (s.intentions?.length) rows.push(['intentions', s.intentions.map((i, n) => `${n + 1}. ${i.text}`).join('  ')]);
    for (const [k, v] of rows) {
      const line = el('div', 'kv');
      line.append(el('span', null, `${k}: `), el('b', null, v));
      st.append(line);
    }
    this.renderMoments();
    this.renderSelf();
    const refl = $('obsReflections');
    refl.replaceChildren();
    for (const r of [...(s.reflections || [])].reverse()) {
      refl.append(el('div', 'mem', `${time(r.t)} · ${r.kind} · ${r.text}`));
    }
    if (!s.reflections?.length) refl.append(el('div', 'mem', 'No reflections yet.'));
    const mem = $('obsMemories');
    mem.replaceChildren();
    for (const r of [...(s.recentMemories || [])].reverse()) {
      const d = el('div', 'mem');
      d.append(el('span', null, `#${r.id} ${time(r.t)} ${r.kind} (${r.importance}) `), el('b', null, r.text));
      mem.append(d);
    }
  }

  renderSelf() {
    const box = $('obsSelf');
    box.replaceChildren();
    const sm = this.state?.selfModel || {};
    for (const [k, v] of Object.entries(sm)) {
      const sec = el('div', 'selfsec');
      sec.append(el('div', 'k', k.replace(/_/g, ' ')), el('div', null, v));
      box.append(sec);
    }
    const hist = this.state?.selfModelHistory || [];
    if (hist.length) {
      box.append(el('div', 'k', `revisions (${hist.length} most recent)`));
      for (const h of [...hist].reverse()) box.append(el('div', 'mem', `${time(h.t)} · ${h.section}: “${h.after}” (why: ${h.reason})`));
    }
  }

  renderMoments() {
    const box = $('obsMoments');
    box.replaceChildren();
    for (const m of [...this.moments].reverse().slice(0, 15)) {
      const d = el('div', 'moment');
      if (m.type === 'reflection') {
        d.append(el('div', 'head', `${time(m.t)} · REFLECTION · ${m.model || ''} · $${m.costUsd ?? 0}`));
        for (const th of m.thoughts || []) d.append(el('div', 'thought', th));
        for (const ins of m.result?.insights || []) d.append(el('div', 'inner', `insight: ${ins.text}`));
        if (m.result?.journal_entry) d.append(el('div', 'inner', `journal: ${m.result.journal_entry}`));
        if (m.result?.self_observation) d.append(el('div', 'inner', `self-observation: ${m.result.self_observation}`));
      } else {
        const trig = m.trigger || {};
        const what = trig.kind === 'speech' ? trig.lines?.join(' | ') : trig.player || trig.place || trig.text || '';
        d.append(el('div', 'head', `${time(m.t)} · ${trig.kind} ${what ? '· ' + what : ''} · ${m.brain}${m.model ? ' / ' + m.model : ''} · ${m.latencyMs}ms · $${m.costUsd ?? 0}`));
        for (const th of m.thoughts || []) d.append(el('div', 'thought', th));
        for (const iv of m.innerVoice || []) d.append(el('div', 'inner', `“${iv}”`));
        for (const a of m.actions || []) {
          d.append(el('div', `act${a.error ? ' err' : ''}`, `${a.tool}(${JSON.stringify(a.input)}) → ${String(a.result).slice(0, 220)}`));
        }
        if (m.refusal) d.append(el('div', 'act err', `declined (${m.refusal})`));
        if (m.error) d.append(el('div', 'act err', `error: ${m.error.message}`));
      }
      box.append(d);
    }
    if (!this.moments.length) box.append(el('div', 'mem', 'Atrax has not woken yet. Speak near it, or wait.'));
  }
}
