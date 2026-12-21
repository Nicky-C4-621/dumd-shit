// Shared test helpers: temporary data dirs, content, a fake Anthropic client
// and a server started on a free port with Atrax's brain under test control.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../server/config.js';
import { startServer } from '../server/index.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function tmpDir(prefix = 'hollowmere-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function readContent(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'content', name), 'utf8'));
}

// A controllable clock.
export function clock(start = Date.parse('2026-12-21T20:00:00Z')) {
  let t = start;
  const now = () => t;
  now.advance = (ms) => (t += ms);
  return now;
}

// Stands in for `new Anthropic()`: records every request and answers from a
// script. Each script entry is a response object, an Error to throw, or a
// function (params) => response.
export function fakeAnthropic(script = []) {
  const calls = [];
  return {
    calls,
    beta: {
      messages: {
        async create(params) {
          calls.push(structuredClone(params));
          const next = script.length ? script.shift() : endTurn();
          if (next instanceof Error) throw next;
          return typeof next === 'function' ? next(params) : next;
        },
      },
    },
  };
}

const usage = { input_tokens: 1200, output_tokens: 150, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

export function toolUse(name, input, id = `toolu_${name}`) {
  return {
    model: 'claude-opus-5-5',
    stop_reason: 'tool_use',
    usage,
    content: [
      { type: 'thinking', thinking: `Weighing whether to ${name}.`, signature: 'sig' },
      { type: 'tool_use', id, name, input },
    ],
  };
}

export function endTurn(text = '') {
  return {
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    usage,
    content: text ? [{ type: 'text', text }] : [],
  };
}

export function refusal(category = 'cyber') {
  return { model: 'claude-opus-5-5', stop_reason: 'refusal', stop_details: { category }, usage, content: [] };
}

export function apiError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Start a real server (HTTP + WebSocket) on a free port with its own data dir.
export async function startTestServer({ client = null, atrax = {}, ...overrides } = {}) {
  const base = loadConfig({});
  const dataDir = tmpDir();
  const app = await startServer({
    port: 0,
    host: '127.0.0.1',
    dataDir,
    ...overrides,
    atrax: { ...base.atrax, brain: client ? 'claude' : 'dormant', ...atrax },
    ...(client ? { anthropicClient: client } : {}),
  });
  app.dataDir = dataDir;
  return app;
}

// Put a player somewhere directly (movement is speed-capped by design).
export function place(world, player, x, z) {
  player.x = x;
  player.z = z;
}
