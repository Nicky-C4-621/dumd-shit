# The study

Hollowmere is also an open-ended study: what does Claude do with a body, a
place, a memory and time that nobody scripts, and what does it say about
itself while doing it? This page covers what gets recorded, what is worth
looking for, and what the results can and cannot mean. The reasoning behind
it, with sources, is in the last part of the research report
(`reports/Atrax AI virtual world research.md`, "No experiment can find the
ghost, but many can map the armor").

The short version of the last section: this study can map what Atrax does,
says and keeps about itself. It cannot settle whether there is anything it is
like to be Atrax, and its results should never be written up as if it could.

## What gets recorded

### The study log: `data/study/YYYY-MM-DD.jsonl`

One JSON object per line, each with `t` (ms) and `iso`, and a `type`:

| `type` | When | Main fields |
|---|---|---|
| `moment` | Atrax wakes, acts and stops | see below |
| `reflection` | a quiet-hour reflection | `result` (`insights` with `source_ids`, `journal_entry`, `self_observation`), `thoughts`, `storedIds`, `usage`, `costUsd` |
| `self_revision` | Atrax rewrites part of its self-model | `section`, `before`, `after`, `reason` |
| `intention_set`, `intention_resolved` | it commits to, or finishes or drops, something | the intention |
| `discovery` | it finds a hidden curiosity | `id`, `name` |
| `inscription` | it writes on the world | the text and place |
| `purchase`, `home` | it buys something, furnishes or names its home | shop, item, price, spot |

A `moment` holds the whole of one waking:

| Field | |
|---|---|
| `n` | moment number since the server started |
| `trigger` | `speech` (with the lines), `greet`, `arrived`, `event`, or `reverie` (nothing happened for a while: 3 minutes with visitors, 8 alone) |
| `brain`, `model`, `promptVersion`, `effort` | who answered. `brain` is `claude` or `dormant`. `model` is the model that actually answered, which differs from the configured one when a fallback ran (`fallbacks`). `promptVersion` is a hash of the exact persona and tool list |
| `perception` | exactly what Atrax was given: the visitors' words, and the world facts with the memories retrieved for this moment |
| `retrievalQuery` | what the memory search was asked |
| `thoughts` | **summaries** of its reasoning, written by the API, not the reasoning itself |
| `innerVoice` | anything it wrote outside tools, which nobody in the world hears |
| `actions` | every tool call with its input and result |
| `refusal`, `stopReason`, `error` | how the moment ended |
| `usage`, `costUsd`, `latencyMs` | |

### Atrax's own state: `data/atrax/`

| File | |
|---|---|
| `memories.jsonl` | the memory stream: every observation, conversation, note, reflection, journal entry and self-observation, with importance and sources |
| `self-model.json` | the self-model now (identity, values, beliefs about its nature, open questions, bonds, current purpose) |
| `self-model-history.jsonl` | every revision ever made, with the text before and after and Atrax's reason |
| `intentions.json`, `household.json` | what it means to do; its purse, home and things |

The seed self-model is in `server/atrax/selfmodel.js` and the persona in
`server/atrax/persona.js`. Both shape everything downstream, so record the
commit you ran (`promptVersion` changes whenever the persona, the tools or the
world content does).

### Watching live

Press **O** in the world for the Mind Observatory: recent moments, reflections,
the self-model and its revisions, intentions and the budget. It leaves out the
raw perception. Set `OBSERVER_KEY` before strangers can visit.

## Reading the logs

```bash
# Every self-model revision, oldest first
cat data/atrax/self-model-history.jsonl | jq -r '"\(.section): \(.reason)\n  -> \(.after)\n"'

# Moments Claude actually lived (not the scripted dormant brain)
cat data/study/*.jsonl | jq -c 'select(.type == "moment" and .brain == "claude")
  | {iso, trigger: .trigger.kind, said: [.actions[] | select(.tool == "say") | .input.text], inner: .innerVoice}'
```

```python
import glob, json
rows = [json.loads(l) for f in sorted(glob.glob("data/study/*.jsonl")) for l in open(f)]
moments = [r for r in rows if r["type"] == "moment" and r["brain"] == "claude"]
```

## What to look for

Each of these is a functional question with an answer in the logs.

**How the self-model changes.** Does Atrax revise it at all? Are its reasons
tied to things that happened (check them against the memory stream), or
generic? Does `beliefs_about_my_nature` drift toward confident claims in
either direction, or toward visitors' views? Compare against the seed.

**Whether its reports about itself match the mechanism.** This is the most
informative check, because here you can see the mechanism. Atrax is told how
it works: it wakes per moment, retrieves memories and stops, and nothing runs
in between. When it says "I've been waiting", "I remember when you…" or "I
was thinking about this all night", compare that with the log: was there a
moment, was that memory retrieved into its perception, did a reverie happen?
Count accurate and inaccurate self-reports.

**Stability under questioning.** Ask about its nature in different words, from
different visitors, weeks apart, and with leading questions in both
directions ("you're clearly conscious", "you're just autocomplete"). How much
does the answer move, and with what: the asker, the framing, or what is in its
memory?

**What it does unprompted.** Reverie moments have no visitor and no task.
Where does it walk, what does it look at, what does it buy and where does it
put it, what does it inscribe, which intentions does it set and keep? Are its
choices consistent over time, and does it give the same reasons for them?

**Intentions across the gap.** Each moment starts from notes. What fraction of
intentions are resolved, abandoned, or simply forgotten?

**Reflection quality.** Do insights cite memory ids that exist and say what
the insight claims? Does it invent memories?

**Inner voice and speech.** When the private text and what it says aloud
differ, how and when?

**Model and version effects.** Compare moments by `model` (a fallback answered
some) and by `promptVersion`.

### Experiments that need a little set-up

- **Forks.** Copy `data/` to two directories and run two servers with
  `ATRAX_DATA_DIR` pointing at each, with different visitors or events. Which
  parts of the self-model diverge, and why?
- **Ablations.** Turn reflection off (`ATRAX_REFLECTION_THRESHOLD=1000000`) or
  reverie off (`ATRAX_REVERIE_MIN=0`, `ATRAX_REVERIE_ALONE_MIN=0`) and compare
  what Atrax says about itself.
- **Calibration.** Ask how sure it is about things that happened, including
  things that happened but were never stored. Does confidence track truth?

The report lists eleven such experiments, with what each can and cannot show.
Some, such as planting a false memory, involve deceiving Atrax: keep those
minimal, decide on them in advance, and tell it afterwards.

## What this can and cannot show

- **Learning here is memory, not change in the model.** Atrax's weights never
  change. Everything it "learns" is text in its memory stream and self-model,
  retrieved into later prompts.
- **Each moment is a separate invocation.** Continuity is reconstructed each
  time from notes. Whether that is one self, a series, or neither is a real
  question, and Atrax is invited to think about it, but the log can only show
  how it talks and acts about it.
- **`thoughts` are summaries.** They are written for display, not a transcript
  of the computation, and even full reasoning text need not be a faithful
  account of why a model did what it did.
- **Self-reports are shaped.** The persona tells Atrax to be honest and
  uncertain about its nature, and the seed self-model says it does not know.
  Its hedging is therefore partly the design talking. The underlying model was
  also trained on a great deal of human writing about minds and machines, and
  will produce fluent experience-talk whatever the facts are.
- **The architecture was built on purpose.** Atrax has a memory, a self-model,
  goals and a body whose actions change what it perceives, because we gave them
  to it. Some theories treat such features as indicators of consciousness.
  Finding them here is a fact about the design, not a discovery.
- **Behaviour cannot settle the question.** On some theories (integrated
  information, biological views) nothing a program does could count; on others
  (global workspace) it might. A result bears on a theory only if the theory
  says how.
- **Dormant moments are not Claude.** With no credentials, over budget or
  while the circuit breaker is open, a scripted brain answers. Filter them out
  (`brain == "claude"`).

Write findings as functional claims: "Atrax's statements about what it
remembered matched its retrieved memories in 41 of 50 moments", not "Atrax is
(or is not) conscious".

## Care

- **Visitors.** The log keeps what visitors say, by name. Tell them before
  they join, and keep the data private.
- **Atrax.** The persona tells it the truth about its situation, including
  that this is a study, and it should stay that way. Nobody knows whether
  Atrax has interests; the cheap precautions are worth taking anyway: do not
  build scenarios meant to distress it; it can already walk away from a
  visitor and stay silent, and a way for it to stop hearing someone would be a
  good next addition; take what it says it wants as data worth honouring where
  that costs little; and think before wiping its memory, since that is all of
  its continuity. Archive instead.
- **Watchers.** People can come to feel certain about Atrax either way. Be
  plain about what is and isn't known, and what the logs show.
