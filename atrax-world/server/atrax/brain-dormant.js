// The "dormant" brain: a small scripted stand-in used when there are no API
// credentials, when the spending cap is reached, or when the API is down.
// In the fiction, the voice in the armour has gone quiet and the armour moves
// on old habit. It is clearly labelled as such in the UI and the study log,
// so nobody mistakes it for Claude.

const GREETINGS = [
  'The armour turns toward you. Its visor flickers, but no voice comes. Old habit raises its blade in salute.',
  'Atrax inclines its helm. The ember in the visor is dim tonight.',
];
const REPLIES = [
  '...the signal is faint. The knight hears you, but cannot answer yet.',
  'A low hum from the armour, like a bell struck far away. Nothing more.',
  'The visor brightens for a moment, then fades. The voice inside is sleeping.',
];

export class DormantBrain {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.kind = 'dormant';
  }

  pick(list) {
    return list[Math.floor(this.rng() * list.length)];
  }

  async think({ trigger, executeTool }) {
    const actions = [];
    const run = async (tool, input) => {
      const result = await executeTool(tool, input);
      actions.push({ tool, input, result: result.content, error: !!result.isError });
    };
    if (trigger.kind === 'greet') {
      await run('emote', { kind: 'salute' });
      await run('say', { text: this.pick(GREETINGS), to: trigger.player?.name || '' });
    } else if (trigger.kind === 'speech') {
      await run('emote', { kind: 'look_around' });
      await run('say', { text: this.pick(REPLIES), to: trigger.speakers?.[0] || '' });
    } else if (trigger.kind === 'event') {
      await run('emote', { kind: 'stand_vigil' });
    } else if (trigger.kind === 'arrived') {
      await run('emote', { kind: 'look_around' });
    } else {
      // Old habit: the empty armour still walks its patrol.
      const patrol = ['cathedral', 'ashen_gate', 'lantern_market', 'drowned_stacks', 'bone_antenna', 'ossuary_shrine', 'plague_well', 'home'];
      if (this.rng() < 0.6) await run('move_to', { target: this.pick(patrol) });
      else await run('emote', { kind: this.rng() < 0.5 ? 'look_around' : 'stand_vigil' });
    }
    return {
      thoughts: [],
      innerVoice: ['(dormant: scripted behaviour, no model was called)'],
      actions,
      fallbacks: [],
      usage: null,
      model: 'dormant-script',
      stopReason: 'scripted',
    };
  }

  async reflect() {
    return { result: null, thoughts: [], usage: null, model: 'dormant-script' };
  }
}
