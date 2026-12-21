// Central configuration. Everything can be overridden with environment variables
// so the same code runs locally, in tests, and on a host.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');

const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

export function loadConfig(env = process.env) {
  return {
    port: num(env.PORT, 8787),
    host: env.HOST || '0.0.0.0',
    dataDir: path.resolve(env.ATRAX_DATA_DIR || path.join(ROOT, 'data')),
    contentDir: path.resolve(env.ATRAX_CONTENT_DIR || path.join(ROOT, 'content')),
    pluginsDir: path.resolve(env.ATRAX_PLUGINS_DIR || path.join(ROOT, 'plugins')),
    clientDir: path.join(ROOT, 'client'),

    // Who may open the Mind Observatory (Atrax's thoughts, memories, self-model).
    // Unset = open to everyone (fine for local study). Set it before going public.
    observerKey: env.OBSERVER_KEY || '',

    tickHz: num(env.TICK_HZ, 10),
    maxPlayers: num(env.MAX_PLAYERS, 40),

    atrax: {
      // 'claude' uses the Anthropic API when credentials exist, else falls back to 'dormant'.
      // 'dormant' is the scripted, no-API brain (useful offline and in tests).
      brain: env.ATRAX_BRAIN || 'claude',
      model: env.ATRAX_MODEL || 'claude-opus-5-5',
      // Effort per kind of thinking. Low keeps conversation snappy; reflection gets more.
      effortChat: env.ATRAX_EFFORT_CHAT || 'low',
      effortReflect: env.ATRAX_EFFORT_REFLECT || 'medium',
      // Server-side refusal fallbacks (beta). Turn off with ATRAX_FALLBACKS=0.
      fallbacks: bool(env.ATRAX_FALLBACKS, true),
      maxToolIterations: num(env.ATRAX_MAX_TOOL_ITERATIONS, 6),
      maxTokens: num(env.ATRAX_MAX_TOKENS, 16000),
      timeoutMs: num(env.ATRAX_TIMEOUT_MS, 45_000),
      // Send world facts as a mid-conversation system message (visitors cannot
      // forge it) and visitor speech as the user turn. Auto-disables on a 400.
      perceptionAsSystem: bool(env.ATRAX_PERCEPTION_AS_SYSTEM, true),

      // When does Atrax think?
      speechDebounceMs: num(env.ATRAX_SPEECH_DEBOUNCE_MS, 1800),
      greetCooldownMs: num(env.ATRAX_GREET_COOLDOWN_MS, 10 * 60 * 1000),
      // Atrax roams and thinks on its own. These set how often a quiet spell
      // wakes it (0 disables), and a hard cap on self-directed moments per hour.
      reverieMinutesWithPlayers: num(env.ATRAX_REVERIE_MIN, 3),
      reverieMinutesAlone: num(env.ATRAX_REVERIE_ALONE_MIN, 8),
      autonomousPerHour: num(env.ATRAX_AUTONOMOUS_PER_HOUR, 12),
      reflectionThreshold: num(env.ATRAX_REFLECTION_THRESHOLD, 60),
      retrievalTopK: num(env.ATRAX_RETRIEVAL_K, 12),

      // Spending guard rails (USD). Pricing is per million tokens and configurable,
      // because prices change: check https://www.anthropic.com/pricing.
      dailyBudgetUsd: num(env.ATRAX_DAILY_BUDGET_USD, 5),
      maxCallsPerMinute: num(env.ATRAX_MAX_CALLS_PER_MIN, 8),
      pricing: {
        input: num(env.PRICE_INPUT_PER_MTOK, 4),
        output: num(env.PRICE_OUTPUT_PER_MTOK, 20),
        cacheWrite: num(env.PRICE_CACHE_WRITE_PER_MTOK, 5),
        cacheRead: num(env.PRICE_CACHE_READ_PER_MTOK, 0.2),
      },
    },

    chat: {
      maxLength: 240,
      // Each player may send this many messages per window.
      burst: num(env.CHAT_BURST, 5),
      windowMs: num(env.CHAT_WINDOW_MS, 10_000),
      // How many Atrax-triggering messages a single player can cause per minute.
      atraxPerPlayerPerMinute: num(env.CHAT_ATRAX_PER_PLAYER_PER_MIN, 4),
    },
  };
}
