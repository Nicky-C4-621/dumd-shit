// The Drowned Bell and the weather of Hollowmere.
// Shows: timers, world events with client effects, and Atrax perceiving them.

const TOLLS = [
  'Somewhere beneath the black water, the Drowned Bell tolls once. The rain seems to pause to listen.',
  'The Drowned Bell tolls. Every ghost-lantern in the Market gutters at the same instant.',
  'A single toll rolls up from the Drowned Stacks, too deep and too slow for any living bell.',
];

const WEATHER_LINES = {
  'acid rain': 'Acid rain hisses on the neon, eating slowly at the stone.',
  'black drizzle': 'A fine black drizzle begins, cold as a coin on the tongue.',
  'grave-fog': 'Grave-fog rolls in from the Stacks. Shapes move inside it that are probably nothing.',
  'static storm': 'A static storm breaks over the Bone Antenna. Lightning writes something across the clouds and erases it.',
  'still, cold air': 'The rain stops. The air goes still and cold, and the city sounds very far away.',
};

export default function bellsAndWeather(api) {
  const { world } = api;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  // The bell: roughly every 12 minutes. At the turn of the UTC hour it matters more.
  api.every(12 * 60_000 + Math.floor(Math.random() * 120_000), () => {
    if (world.players.size === 0) return; // nobody to hear it
    const solemn = new Date().getUTCMinutes() < 12;
    api.worldEvent({
      text: pick(TOLLS),
      importance: solemn ? 5 : 3,
      fx: 'bell',
      x: 62, z: 6, radius: null, // heard everywhere
    });
  });

  // Weather drifts every 8-15 minutes.
  const shift = () => {
    const options = world.content.weather.filter((w) => w !== world.weather);
    const next = pick(options);
    world.setWeather(next);
    api.worldEvent({ text: WEATHER_LINES[next] || `The weather turns: ${next}.`, importance: 2, fx: next === 'static storm' ? 'lightning' : null });
  };
  api.every(8 * 60_000 + Math.floor(Math.random() * 7 * 60_000), () => {
    if (world.players.size > 0) shift();
  });
}
