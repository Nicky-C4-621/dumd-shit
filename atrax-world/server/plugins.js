// Plugins are how Hollowmere grows. Drop a .js file in /plugins that exports a
// default function; it receives this API. See docs/EXTENDING.md.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function createPluginApi({ world, config, atraxTools, log = console.log }) {
  const timers = [];
  const api = {
    world,
    config,
    log: (...args) => log('[plugin]', ...args),

    // world events: playerJoin, playerLeave, speech, atraxSpoke, atraxArrived, worldEvent, weather, tick
    on(event, fn) {
      world.events.on(event, fn);
    },

    every(ms, fn) {
      const h = setInterval(() => {
        try {
          fn();
        } catch (err) {
          api.log('timer error', err);
        }
      }, ms);
      h.unref?.();
      timers.push(h);
      return h;
    },

    // Narrate something that happens. Players see it in chat (and `fx` can
    // trigger a client effect: 'bell', 'lightning', 'wisps', 'flicker').
    // Atrax remembers it if in range, and wakes up for importance >= 5.
    worldEvent(evt) {
      return world.worldEvent(evt);
    },

    // Give Atrax a new ability. `definition` is a Claude tool definition
    // (name, description, input_schema; prefer strict: true). `handler(input,
    // ctx)` must return { content: string, isError?: boolean }.
    addAtraxTool(definition, handler) {
      if (!definition?.name || typeof handler !== 'function') throw new Error('addAtraxTool needs a definition and handler');
      atraxTools.push({ definition, handler });
    },

    broadcast(msg) {
      world.broadcast(msg);
    },

    stop() {
      for (const h of timers) clearInterval(h);
    },
  };
  return api;
}

export async function loadPlugins(dir, api) {
  if (!fs.existsSync(dir)) return [];
  const loaded = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    try {
      const mod = await import(pathToFileURL(path.join(dir, file)).href);
      if (typeof mod.default === 'function') {
        await mod.default(api);
        loaded.push(file);
      }
    } catch (err) {
      console.error(`[plugin] ${file} failed to load:`, err);
    }
  }
  return loaded;
}
