// Street clutter: the small things that make the city lived-in and dead.
// ctx: { lib (AssetLibrary or null), layout, colliders, animated, lights }
// Runs after the ground, buildings, landmarks and curiosities are placed, so
// layout.isClear() knows what is already taken.
import { mulberry32 } from './util.js';

const rand = mulberry32(303); // eslint-disable-line no-unused-vars

export function buildClutter(scene, world, ctx) { // eslint-disable-line no-unused-vars
  // Nothing yet: see docs/EXTENDING.md.
}
