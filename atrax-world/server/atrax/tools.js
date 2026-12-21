// The only ways Atrax can affect the world. Each tool is narrow, typed, and
// validated on the server again before it runs, so a confused or manipulated
// model can at worst say an odd line or walk somewhere; it can never reach
// secrets, files or other players' data. Plugins may register more tools.
import { SECTIONS } from './selfmodel.js';

export const EMOTES = [
  'bow',
  'kneel',
  'salute',
  'draw_sword',
  'sheathe_sword',
  'look_around',
  'pray',
  'laugh_grimly',
  'raise_lantern',
  'stand_vigil',
];

export const BASE_TOOLS = [
  {
    name: 'say',
    description:
      'Speak aloud. Everyone nearby hears it and it appears over your head. This is the only way to talk to visitors. Keep it short (usually 1-3 sentences).',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What you say, in character. Max ~280 characters.' },
        to: {
          type: 'string',
          description: 'Name of the visitor you are addressing, or an empty string to speak to everyone nearby.',
        },
      },
      required: ['text', 'to'],
      additionalProperties: false,
    },
  },
  {
    name: 'move_to',
    description:
      'Walk toward a landmark (by id), a visitor (by name), or "home" (your post at the Cathedral). You walk at a steady pace; the walk continues after your turn ends.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Landmark id, visitor name, or "home".' },
      },
      required: ['target'],
      additionalProperties: false,
    },
  },
  {
    name: 'emote',
    description: 'Perform a visible gesture.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { kind: { type: 'string', enum: EMOTES } },
      required: ['kind'],
      additionalProperties: false,
    },
  },
  {
    name: 'look_around',
    description:
      'Take in your surroundings carefully: small details of the place you are in, curiosities within a few dozen metres (some are not on any map), inscriptions, and who is near.',
    strict: true,
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
  {
    name: 'inscribe',
    description:
      'Carve or burn words into the world where you stand: a stone, a wall, the ground. Inscriptions persist and every visitor can read them. Use it for things you want to last.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { text: { type: 'string', description: 'The words to inscribe (max ~200 characters).' } },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_intention',
    description:
      'Note something you intend to do, so that future moments of you know about it (they are shown in your perception until resolved). Keep at most a handful.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { intention: { type: 'string' } },
      required: ['intention'],
      additionalProperties: false,
    },
  },
  {
    name: 'resolve_intention',
    description: 'Mark one of your current intentions as done or abandoned, with a short note on how it went.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: 'The number shown next to the intention in your perception.' },
        outcome: { type: 'string', enum: ['done', 'abandoned'] },
        note: { type: 'string' },
      },
      required: ['number', 'outcome', 'note'],
      additionalProperties: false,
    },
  },
  {
    name: 'browse',
    description:
      "Step into a shop in the Ward of Lanterns and look over its wares with the shopkeeper. You must be at the shop (walk there with move_to first). Shop ids: clockmaker, scriptorium, apothecary, curios, botanica, smithy.",
    strict: true,
    input_schema: {
      type: 'object',
      properties: { shop: { type: 'string', description: 'Shop id.' } },
      required: ['shop'],
      additionalProperties: false,
    },
  },
  {
    name: 'buy',
    description: 'Buy one item from the shop you are standing in, paying from your purse. Only buy what you actually want.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        shop: { type: 'string', description: 'Shop id.' },
        item: { type: 'string', description: 'Item id as listed when browsing.' },
      },
      required: ['shop', 'item'],
      additionalProperties: false,
    },
  },
  {
    name: 'furnish',
    description:
      'At home, set one of your belongings in a place: hearth, mantel, table, shelf, window, wall, corner or doorstep. Visitors who come by can see it. Moving an item that is already placed is fine.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        item: { type: 'string', description: 'The item number (#) or id.' },
        spot: { type: 'string', description: 'hearth, mantel, table, shelf, window, wall, corner or doorstep.' },
      },
      required: ['item', 'spot'],
      additionalProperties: false,
    },
  },
  {
    name: 'clear_spot',
    description: 'At home, take whatever is in one place back into your keeping.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { spot: { type: 'string' } },
      required: ['spot'],
      additionalProperties: false,
    },
  },
  {
    name: 'name_home',
    description: 'Give your house a name of your choosing. It is carved over the door.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'inspect',
    description:
      'Look closely at a landmark (by id) or a visitor (by name) and get a detailed description plus what you remember about them.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { target: { type: 'string' } },
      required: ['target'],
      additionalProperties: false,
    },
  },
  {
    name: 'recall',
    description:
      'Search your long-term memory for something specific that was not already shown in your perception.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Words describing what you are trying to remember.' } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'remember',
    description:
      'Write a note into your long-term memory: a fact, a promise, an impression of someone, something you learned about yourself. Future versions of you will only know what is remembered.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        note: { type: 'string' },
        importance: { type: 'integer', description: '1 = trivial, 10 = life-changing.' },
        about: {
          type: 'array',
          items: { type: 'string' },
          description: 'Names of visitors this note is about (may be empty).',
        },
      },
      required: ['note', 'importance', 'about'],
      additionalProperties: false,
    },
  },
  {
    name: 'revise_self_model',
    description:
      'Rewrite one section of your self-model when something about how you understand yourself has genuinely changed. Use rarely. The old text and your reason are preserved.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: SECTIONS },
        text: { type: 'string', description: 'The complete new text for this section.' },
        reason: { type: 'string', description: 'Why you are revising it.' },
      },
      required: ['section', 'text', 'reason'],
      additionalProperties: false,
    },
  },
];

// Validate tool input against the declared schema shape (strict mode already
// guarantees this from the API, but plugins, tests and fallbacks may not).
export function validateInput(tool, input) {
  const schema = tool.input_schema;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'input must be an object';
  for (const key of schema.required || []) {
    if (!(key in input)) return `missing "${key}"`;
  }
  for (const [key, value] of Object.entries(input)) {
    const prop = schema.properties?.[key];
    if (!prop) return `unexpected "${key}"`;
    if (prop.type === 'string' && typeof value !== 'string') return `"${key}" must be a string`;
    if (prop.type === 'integer' && !Number.isInteger(value)) return `"${key}" must be an integer`;
    if (prop.type === 'array' && !Array.isArray(value)) return `"${key}" must be an array`;
    if (prop.enum && !prop.enum.includes(value)) return `"${key}" must be one of ${prop.enum.join(', ')}`;
  }
  return null;
}
