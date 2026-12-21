// The Whispering Well answers those who speak near it, and Atrax gains a new
// ability: listening to the dead at the Bone Antenna.
// Shows: reacting to player speech, and giving Atrax a new tool.

const FRAGMENTS = [
  '...the god did not die. It is only listening very hard...',
  '...I left my name in the Gate. Has anyone read it...',
  '...knight, knight, who wears your armour when you are asleep...',
  '...the water remembers everything we forgot...',
  '...do not trust the lantern that is warm...',
  '...we are still counting the bells. We lost count at the flood...',
  '...if you hear this, the signal is not severed. Not yet...',
];

export default function whisperingWell(api) {
  const { world } = api;
  const well = world.landmarks.find((l) => l.id === 'plague_well');
  const antenna = world.landmarks.find((l) => l.id === 'bone_antenna');
  const lastEcho = new Map();

  if (well) {
    api.on('speech', ({ player, text }) => {
      if (Math.hypot(player.x - well.x, player.z - well.z) > well.radius + 6) return;
      const t = Date.now();
      if (t - (lastEcho.get(player.id) || 0) < 30_000) return;
      lastEcho.set(player.id, t);
      // The well repeats the last few words back, slightly wrong.
      const words = text.split(/\s+/).filter(Boolean);
      const tail = words.slice(-3).reverse().join(' ').toLowerCase();
      if (!tail) return;
      setTimeout(() => {
        api.worldEvent({
          text: `The Whispering Well answers ${player.name} in a voice that is almost theirs: "${tail}..."`,
          importance: 2,
          fx: 'wisps',
          x: well.x, z: well.z, radius: 30,
        });
      }, 1400);
    });
  }

  if (antenna) {
    api.addAtraxTool(
      {
        name: 'listen_to_the_dead',
        description:
          'Press your helm to the Bone Antenna and listen to the broadcast of the dead. Only works within 15 metres of the antenna (id: bone_antenna).',
        strict: true,
        input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
      },
      async (_input, { world: w, mind }) => {
        const d = Math.hypot(w.atrax.x - antenna.x, w.atrax.z - antenna.z);
        if (d > 15) return { content: `You are ${Math.round(d)}m from the Bone Antenna; you hear only rain.`, isError: true };
        const heard = FRAGMENTS[Math.floor(Math.random() * FRAGMENTS.length)];
        mind.memory.add({ kind: 'event', text: `At the Bone Antenna I heard the dead broadcast: "${heard}"`, importance: 5 });
        w.worldEvent({ text: 'Atrax presses its helm to the Bone Antenna. The amber light at the tip pulses faster.', importance: 1, fx: 'flicker', x: antenna.x, z: antenna.z, radius: 40 });
        return { content: `Through the static, many voices at once: "${heard}"` };
      },
    );
  }
}
