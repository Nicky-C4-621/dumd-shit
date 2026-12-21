// Atrax's Claude-powered brain. Each "moment" is a fresh, short conversation:
//   user: <perception>…</perception>   ->   Claude thinks, calls tools   ->   done.
// Continuity lives in the memory stream and self-model, not in a growing chat
// transcript, which keeps every request small, cacheable and fully loggable.
//
// We own the loop (Messages API, manual tool loop) rather than a hosted agent
// because a game character needs tight latency control, server-side validation
// of every action, and a complete record of each step for the study.
import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { validateInput } from './tools.js';

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const REFLECTION_SCHEMA = {
  type: 'object',
  properties: {
    insights: {
      type: 'array',
      description: 'Up to 4 higher-level conclusions drawn from the memories.',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          importance: { type: 'integer' },
          source_ids: { type: 'array', items: { type: 'integer' } },
        },
        required: ['text', 'importance', 'source_ids'],
        additionalProperties: false,
      },
    },
    journal_entry: {
      type: 'string',
      description: "A short first-person journal entry in Atrax's voice about this stretch of time.",
    },
    self_observation: {
      type: 'string',
      description:
        'One honest sentence about what you notice about your own processing or identity right now, including uncertainty. Empty string if nothing.',
    },
  },
  required: ['insights', 'journal_entry', 'self_observation'],
  additionalProperties: false,
};

export class ClaudeBrain {
  constructor({ client = null, config, persona, tools }) {
    // A game character should answer in seconds, not minutes: cap each request.
    this.client = client || new Anthropic({ timeout: config.timeoutMs ?? 45_000, maxRetries: 2 });
    this.config = config;
    this.persona = persona;
    this.tools = tools;
    this.kind = 'claude';
    // Which exact prompt and tool set produced a moment: logged with each one so
    // study results can be tied to the persona and content they came from.
    this.promptVersion = crypto.createHash('sha256').update(JSON.stringify({ persona, tools })).digest('hex').slice(0, 12);
  }

  _base(effort) {
    const params = {
      model: this.config.model,
      max_tokens: this.config.maxTokens,
      // Stable prefix: tools + persona. The breakpoint caches both.
      system: [{ type: 'text', text: this.persona, cache_control: { type: 'ephemeral' } }],
      // Thinking is always on for this model; ask for readable summaries so the
      // study log can show what Atrax was weighing (these are summaries, not raw thoughts).
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort },
    };
    if (this.config.fallbacks) {
      params.betas = [FALLBACK_BETA];
      params.fallbacks = 'default';
    }
    return params;
  }

  // `perception` is either a string (one user turn) or a messages array:
  // [user: what visitors said (untrusted), system: world facts (trusted)].
  async think({ perception, effort, executeTool, metadata }) {
    const messages = typeof perception === 'string' ? [{ role: 'user', content: perception }] : [...perception];
    const trace = { thoughts: [], innerVoice: [], actions: [], fallbacks: [], usage: emptyUsage(), model: null };
    let stopReason = null;

    for (let i = 0; i < this.config.maxToolIterations; i++) {
      const response = await this.client.beta.messages.create({
        ...this._base(effort),
        tools: this.tools,
        tool_choice: { type: 'auto' },
        // Top-level automatic caching covers the growing tool-loop tail.
        cache_control: { type: 'ephemeral' },
        ...(metadata ? { metadata } : {}),
        messages,
      });
      addUsage(trace.usage, response.usage);
      trace.model = response.model;
      stopReason = response.stop_reason;
      const content = echoable(response.content);

      for (const block of response.content) {
        if (block.type === 'thinking' && block.thinking) trace.thoughts.push(block.thinking);
        else if (block.type === 'text' && block.text.trim()) trace.innerVoice.push(block.text.trim());
        else if (block.type === 'fallback') trace.fallbacks.push(`${block.from?.model} -> ${block.to?.model}`);
      }

      if (stopReason === 'refusal') {
        trace.refusal = response.stop_details?.category ?? 'unspecified';
        break;
      }
      if (stopReason === 'pause_turn') {
        messages.push({ role: 'assistant', content });
        continue;
      }
      const toolUses = content.filter((b) => b.type === 'tool_use');
      if (stopReason !== 'tool_use' || toolUses.length === 0) break;

      messages.push({ role: 'assistant', content });
      const results = [];
      for (const call of toolUses) {
        const tool = this.tools.find((t) => t.name === call.name);
        const problem = tool ? validateInput(tool, call.input) : `unknown tool "${call.name}"`;
        let result;
        if (problem) {
          result = { content: `Error: ${problem}`, isError: true };
        } else {
          try {
            result = await executeTool(call.name, call.input);
          } catch (err) {
            result = { content: `Error: ${err.message}`, isError: true };
          }
        }
        trace.actions.push({ tool: call.name, input: call.input, result: result.content, error: !!result.isError });
        results.push({
          type: 'tool_result',
          tool_use_id: call.id,
          content: String(result.content ?? 'ok'),
          ...(result.isError ? { is_error: true } : {}),
        });
      }
      // All results for one assistant turn go back in a single user message.
      messages.push({ role: 'user', content: results });
    }
    trace.stopReason = stopReason;
    return trace;
  }

  async reflect({ prompt, effort }) {
    const response = await this.client.beta.messages.create({
      ...this._base(effort),
      output_config: { effort, format: { type: 'json_schema', schema: REFLECTION_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    });
    const thoughts = response.content.filter((b) => b.type === 'thinking' && b.thinking).map((b) => b.thinking);
    if (response.stop_reason === 'refusal') {
      return { refusal: true, thoughts, usage: response.usage, model: response.model };
    }
    const text = response.content.find((b) => b.type === 'text')?.text ?? '';
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    return { result: sanitizeReflection(parsed), thoughts, usage: response.usage, model: response.model };
  }
}

// After a mid-output fallback, blocks that came before the last `fallback`
// marker (other than text) must not be echoed back; the marker itself stays.
export function echoable(content) {
  let last = -1;
  content.forEach((b, i) => {
    if (b.type === 'fallback') last = i;
  });
  if (last <= 0) return content;
  return content.filter(
    (b, i) => i >= last || !['thinking', 'redacted_thinking', 'tool_use', 'server_tool_use'].includes(b.type),
  );
}

function sanitizeReflection(p) {
  if (!p || typeof p !== 'object') return { insights: [], journal_entry: '', self_observation: '' };
  const insights = Array.isArray(p.insights) ? p.insights.slice(0, 4) : [];
  return {
    insights: insights
      .filter((x) => x && typeof x.text === 'string' && x.text.trim())
      .map((x) => ({
        text: x.text.trim().slice(0, 600),
        importance: Number.isInteger(x.importance) ? Math.max(1, Math.min(10, x.importance)) : 5,
        source_ids: Array.isArray(x.source_ids) ? x.source_ids.filter(Number.isInteger).slice(0, 20) : [],
      })),
    journal_entry: typeof p.journal_entry === 'string' ? p.journal_entry.slice(0, 1500) : '',
    self_observation: typeof p.self_observation === 'string' ? p.self_observation.slice(0, 500) : '',
  };
}

export function emptyUsage() {
  return { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
}

export function addUsage(total, u = {}) {
  for (const k of Object.keys(total)) total[k] += u?.[k] || 0;
  return total;
}

// True when the SDK will be able to find credentials (API key, auth token,
// or an `ant auth login` profile on disk).
export async function hasCredentials(env = process.env) {
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return true;
  try {
    const os = await import('node:os');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dir = path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'anthropic');
    return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}
