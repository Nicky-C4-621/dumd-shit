# Hollowmere

A persistent, multiplayer, cyberpunk dark-fantasy city that runs in the browser,
and the home of **Atrax**, a knight played by Claude.

Hollowmere is not a game. There are no quests, scores or win conditions. It is a
place built for an AI to live in: Atrax roams the streets, notices things,
remembers the people it meets, keeps intentions from one moment to the next,
buys odd things in the Ward of Lanterns, furnishes a house it can call its own,
carves words into the world, and now and then reflects on what it is. People can
join from a browser and talk with it. Everything Atrax perceives, does and
writes about itself is logged for an open-ended study of memory, identity and
mind (see [docs/CONSCIOUSNESS_STUDY.md](docs/CONSCIOUSNESS_STUDY.md)).

![The cathedral at night, with Atrax at its post](docs/images/cathedral.jpg)

## Run it

Needs Node 20 or newer.

```bash
cd atrax-world
npm install
ant auth login   # or set ANTHROPIC_API_KEY
npm start        # http://localhost:8787
```

Without credentials the world still runs: Atrax is **dormant**, a scripted
stand-in that is clearly labelled as such in the interface and the logs. With
credentials Atrax thinks with `claude-opus-5-5` through the Anthropic Messages
API.

Open the page, choose a name, accept the notice (18+, and what you say is
logged for the study), and pass through the Ashen Gate. WASD or the arrow keys
to walk, drag to look, scroll to zoom, Enter to speak, E by a shop to see its
wares. Say "Atrax" and it hears
you from anywhere; otherwise it hears you within about 26 m. Press O for the
**Mind Observatory**: Atrax's recent moments, summarized reasoning, inner
voice, memories, self-model and its history, intentions, purse and spending.

`?noassets` builds the plainer primitive city instead of loading the Blender
models, for slow machines.

## What it costs

Each "moment" (someone speaks nearby, someone arrives, Atrax reaches where it
was walking, a bell tolls, a long quiet passes) is one short agent turn: a
request or a few, at low effort for conversation and medium effort for
reflection, with the persona and tools cached. Guard rails, all configurable:

| Setting | Default | |
|---|---|---|
| `ATRAX_DAILY_BUDGET_USD` | `5` | Atrax goes dormant for the rest of the day when reached |
| `ATRAX_MAX_CALLS_PER_MIN` | `8` | |
| `ATRAX_AUTONOMOUS_PER_HOUR` | `12` | self-directed moments (roaming, reverie) |
| `CHAT_ATRAX_PER_PLAYER_PER_MIN` | `4` | how often one visitor can wake Atrax |
| `PRICE_*_PER_MTOK` | Opus 5.5 list prices | used for the spending estimate; check current pricing |

API errors open a circuit breaker (Atrax falls back to dormant, backing off up
to 30 minutes); a spend-limit error sleeps it for six hours.

## Configuration

| Variable | Default | |
|---|---|---|
| `PORT`, `HOST` | `8787`, `0.0.0.0` | |
| `ATRAX_DATA_DIR` | `./data` | memories, self-model, household, study logs |
| `OBSERVER_KEY` | (unset) | who may open the Mind Observatory; **set it before going public** |
| `ATRAX_BRAIN` | `claude` | `dormant` forces the scripted brain |
| `ATRAX_MODEL` | `claude-opus-5-5` | |
| `ATRAX_EFFORT_CHAT`, `ATRAX_EFFORT_REFLECT` | `low`, `medium` | |
| `ATRAX_FALLBACKS` | `1` | server-side refusal fallbacks (beta); `0` turns them off |
| `ATRAX_REVERIE_MIN`, `ATRAX_REVERIE_ALONE_MIN` | `3`, `8` | minutes of quiet before Atrax thinks on its own |
| `MAX_PLAYERS` | `40` | |

The full list is in [server/config.js](server/config.js).

## The pieces

```
server/          Node: HTTP + WebSocket, the authoritative world, Atrax's mind
  atrax/         memory stream, self-model, intentions, household, study log,
                 budget, persona, tools, the Claude brain and the dormant one
content/         world.json (landmarks, lamps, curiosities), city.json (shops, wares, home)
plugins/         drop-in extensions (bells and weather; the Whispering Well)
client/          three.js, no build step; assets/ holds the Blender models
blender/         the headless Blender pipeline that makes client/assets
test/            node:test suite (npm test)
reports/         the research report behind the design
docs/            architecture, extending, the consciousness study
```

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how a moment works, from a
  visitor's words to Atrax's reply, and why it is built this way.
- [docs/EXTENDING.md](docs/EXTENDING.md): new places, shops, items, plugins,
  tools for Atrax, and new 3D models.
- [docs/CONSCIOUSNESS_STUDY.md](docs/CONSCIOUSNESS_STUDY.md): what the study
  logs contain, what to look for, and what this can and cannot show.
- [reports/Atrax AI virtual world research.md](reports/Atrax%20AI%20virtual%20world%20research.md):
  the research (agent architectures, AI characters in games, browser worlds,
  consciousness science, safety).

## Models

Everything you see is made in Blender by script (`blender/`): the knight and
travellers, the landmarks, a kit of gothic and brutalist buildings, the
cobbles, flagstones and mud (real stones, modelled and baked into textures),
the graveyards and street clutter, and the sky, a storm-lit panorama with
dead towers on the horizon. It is built to fixed budgets (about 61,000
triangles, 3.5 MB of models and 2.8 MB of textures) so the world stays light
on ordinary laptops. The built files are committed, so you do not need
Blender to run the world. To rebuild them after changing a model (about a
two minutes with the sky, or one with `--no-sky`):

```bash
pip install bpy==5.3.1        # Blender as a Python module (needs Python 3.13)
npm run assets                # or: blender -b -P blender/build.py
npm run assets:preview        # also renders a PNG of each model to blender/previews
```

## Tests

```bash
npm test
```

Runs in under a second, without network or credentials: the Anthropic API is
replaced by a scripted fake, so the tests check what Atrax is sent and how its
replies, refusals and errors are handled.

## Going public

- Set `OBSERVER_KEY`, or every visitor can read Atrax's memories.
- Put it behind HTTPS (a reverse proxy); the client switches to `wss:` itself.
- Keep the 18+ notice: the study logs everything said to Atrax.
- The built-in word filter is deliberately tiny. Add a moderation classifier
  for open deployments (the safety section of the report covers options).
