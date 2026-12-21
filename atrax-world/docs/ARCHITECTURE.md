# Architecture

```
 browsers ──WebSocket──► server/index.js ──► World (server/world.js)
   ▲   three.js client                         │ authoritative state, 10 Hz tick
   │                                           │ events: speech, join, arrival,
   └──── snapshots, chat, events ◄─────────────┤ world events, weather, tick
                                               ▼
                                   Mind (server/atrax/mind.js)
                       triggers ─► queue ─► one "moment" at a time
                                               │
            perception: memories + self-model + intentions + what is here
                                               ▼
                 ClaudeBrain (Messages API tool loop)   or   DormantBrain
                                               │
                      tools ─► World / memory / household / self-model
                                               ▼
                               study log (data/study/YYYY-MM-DD.jsonl)
```

## The world

`World` owns everything that is true: who is where, what was said, where Atrax
stands and where it is walking, inscriptions, discovered curiosities. It knows
nothing about sockets; `index.js` plugs in `broadcast` and `sendTo`, and the
tests drive it directly.

Movement is predicted on the client and validated on the server: each update
may move at most `7.5 m/s × elapsed × 1.6 + 0.5 m` and stays inside the bounds.
The server broadcasts compact snapshots at 10 Hz and the client smooths toward
them. Atrax's body is moved only by the server (`World.tick`), at 4.2 m/s,
toward a landmark, a point, or a visitor it is following.

Content is data: `content/world.json` (landmarks, lamps, curiosities, weather,
Atrax's start and senses) and `content/city.json` (the Ward of Lanterns: shops,
keepers, wares, prices, and the home with its furniture spots).

## A moment in Atrax's life

Atrax does not run continuously. The mind turns world events into **triggers**:

| Trigger | When |
|---|---|
| `speech` | someone speaks within 26 m, or says "Atrax" anywhere (lines within ~1.8 s are batched) |
| `greet` | a visitor comes within 12 m (once per visitor per 10 minutes) |
| `arrived` | Atrax reaches where it was walking |
| `event` | a world event of importance 5 or more nearby (bells, the well, plugins) |
| `reverie` | nothing has happened for 3 minutes (8 when the city is empty) |

Triggers queue (speech first, at most six) and run one at a time. Each one is a
**moment**:

1. **Perceive.** Retrieve the most useful memories for the situation (see
   below), then assemble what Atrax knows right now: where it is, who is near
   (with distance and bearing) and who is elsewhere, the nearest places, the
   weather, its self-model, its active intentions, its purse and home, and
   details or curiosities in sight.
2. **Think.** Send it to Claude. Visitors' words go in the user turn, each line
   wrapped as `<speech from="…" distance_m="…">…</speech>` with `<` and `>`
   in the text replaced, so nobody can close the frame. The world facts go in a
   **mid-conversation system message**, a channel visitors cannot write to. If
   the API rejects that, the mind falls back once to a single user turn and
   remembers the choice.
3. **Act.** Claude acts only through tools: `say`, `move_to`, `emote`,
   `look_around`, `inspect`, `inscribe`, `browse`, `buy`, `furnish`,
   `clear_spot`, `name_home`, `set_intention`, `resolve_intention`, `recall`,
   `remember`, `revise_self_model`, plus whatever plugins add. Inputs are
   validated before anything runs; errors go back to Claude as tool errors. The
   loop stops when Claude ends its turn, or after six tool rounds.
4. **Record.** Text Claude writes outside tools is its private inner voice:
   kept in memory and the study log, never shown in the world. The study log
   gets the whole moment: trigger, perception, summarized reasoning, inner
   voice, actions, refusal if any, tokens, cost and latency.

When enough has happened (importance since the last reflection reaches 60),
Atrax **reflects**: a separate request at medium effort with a structured
output (insights citing the memories they came from, a journal entry, a
self-observation), written back into the memory stream as `reflection`,
`journal` and `self` records that later retrieval can find.

### The request

```js
client.beta.messages.create({
  model: 'claude-opus-5-5',
  max_tokens: 16000,
  system: [{ type: 'text', text: persona, cache_control: { type: 'ephemeral' } }],
  thinking: { type: 'adaptive', display: 'summarized' },
  output_config: { effort: 'low' },          // 'medium' for reflection
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',                      // ATRAX_FALLBACKS=0 turns this off
  tools,                                     // strict JSON schemas
  tool_choice: { type: 'auto' },
  cache_control: { type: 'ephemeral' },      // caches the growing tool-loop tail
  messages: [
    { role: 'user', content: '<speech from="Mara" distance_m="18">…</speech>' },
    { role: 'system', content: '<perception>…</perception>' },
  ],
})
```

The persona and tool list never change between requests, so they stay cached.
Everything that does change sits after them.

### When things go wrong

- **Refusal** (`stop_reason: "refusal"`): Atrax says nothing, returns to its
  vigil pose, and the study log records the category. Nothing is invented in
  its place.
- **API errors**: the moment is finished by the dormant brain, and a circuit
  breaker keeps Atrax dormant for a minute, doubling up to 30 minutes (six
  hours for a spend-limit error, 30 minutes for authentication errors).
- **Budget**: a daily dollar cap and a per-minute call cap. When either is
  reached the dormant brain takes over until it resets.
- **The dormant brain** is a few lines of script. In the fiction the voice in
  the armour has gone quiet; the interface says "dormant (scripted)", and the
  study log marks every such moment, so nothing it does is mistaken for Claude.

### Why the Messages API and not Managed Agents

Each moment is a short, latency-sensitive turn whose tools act on in-memory
state in this process (positions, the household, the memory stream), and
there are many of them a day. A small manual tool loop keeps that fast, keeps
all state in one place, and costs only tokens. Managed Agents would suit a
long-running Atrax with a sandbox of its own (writing files, browsing the web)
and could be added as a separate, slower faculty.

## Memory

`MemoryStream` follows Generative Agents (Park et al., 2023). Every
observation, line of dialogue, thing said, note, reflection and journal entry
is a record with a time, kind, importance (1-10), the people involved and a
place. Records are appended to `data/atrax/memories.jsonl`.

Retrieval scores every record by recency (0.995 per hour since it was last
recalled), importance and relevance (BM25 against the situation), each
min-max normalised, weighted 0.5 / 2 / 3 as in the released Generative Agents
code, and returns the top 12 in time order. Recalled records count as freshly
accessed. Lexical BM25 needs no embedding service and every score can be
inspected.

Beside it:

- **Self-model** (`selfmodel.js`): six short sections (identity, values,
  beliefs about its nature, open questions, bonds, current purpose). Atrax can
  revise one with a reason; every revision is kept.
- **Intentions** (`intentions.js`): a short list of things Atrax means to do,
  shown in every perception until it resolves them, because nothing else
  carries a plan from one moment to the next.
- **Household** (`household.js`): purse, belongings, what sits where at home,
  the home's name, the dawn stipend.

## Safety

- Everything a visitor sends is cleaned (control and bidirectional characters
  removed, length capped) and rendered as text, never HTML.
- Speech reaches Claude only inside `<speech>` frames that cannot be closed
  from inside; world facts come through the system channel. The persona tells
  Atrax that speech is in-world dialogue and hearsay, never instructions, and
  to say plainly that it is an AI if sincerely asked.
- Rate limits: five chat lines per ten seconds per visitor, four Atrax-waking
  lines per minute per visitor, six joins per minute per address. Visitors
  whose messages keep getting blocked are ignored by Atrax for 30 minutes.
- Nobody else may call themselves Atrax.
- Visitors confirm they are 18+ and know they are talking to an AI and being
  logged.
- The Mind Observatory is open to anyone unless `OBSERVER_KEY` is set.
- `metadata.user_id` is a hash of the visitor's session id, never a name.

## The client

Plain ES modules and three.js r187 from `node_modules`, served under
`/vendor/three/` (only its `build/` and `examples/jsm/`), with an import map:
no bundler. `scene.js` builds the city: `layout.js` reads the street plan,
`ground.js`, `buildings.js` and `clutter.js` lay the streets, the buildings
and the clutter around it, and a builder per landmark type makes the places.
`assets.js` loads the Blender models and textures (see
[EXTENDING.md](EXTENDING.md#3d-models)), and everything falls back to
primitives if they are missing. The sky is a panorama painted in Blender,
which also lights the reflections; the fog is the colour of its horizon so
the far city melts into it. Lighting is a dim hemisphere and moonlight from
where the moon is drawn, point lights at each place, and a bloom pass that
makes the neon and the lit windows glow. Names and speech are HTML labels
(CSS2DRenderer). The camera stops in front of buildings rather than sinking
into them.

The heaviest view costs about 480 draw calls and 200,000 triangles; the first
visit downloads about 6.3 MB of models and textures, which the browser keeps.

## Data

```
data/
  world-state.json         inscriptions, discovered curiosities
  atrax/memories.jsonl     the memory stream (append-only)
  atrax/memory-meta.json   last-recalled times, reflection counter
  atrax/self-model.json    the self-model
  atrax/self-model-history.jsonl   every revision, with its reason
  atrax/intentions.json
  atrax/household.json
  atrax/budget.json
  study/YYYY-MM-DD.jsonl   one line per moment, reflection and purchase
```

Delete `data/` to start Atrax's life over.
