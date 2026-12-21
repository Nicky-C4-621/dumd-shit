# LLM Agent Architectures for Persistent, Believable, Learning Game Characters (for "Atrax", a Claude-powered cyberpunk knight)

Research date: 2026-12-21. Dating convention: **[2023]/[2024] = older foundational work**, **[2025]/[2026] = newer findings**.

Source-access note for the report writer: in this research session the network sandbox blocked arxiv.org, ar5iv, letta.com, docs.letta.com, voyager.minedojo.org and substack.com. Primary sources actually read in full: the official Generative Agents GitHub source code, the Voyager GitHub README, Anthropic's engineering blog on context engineering, and Anthropic's memory tool documentation. Paper-level numbers for the arXiv papers come from search-engine summaries of those papers and secondary write-ups, and are marked as such. Numbers I believe are in the papers but could not re-check are listed under **Gaps**, not under Cited Findings.

---

## Q1. Generative Agents ("Smallville", Park et al. 2023) and the 2024 "1,000 People" follow-up: memory stream, retrieval scoring, reflection, planning, ablations

### Takeaway
[2023] Generative Agents store every observation in natural language in a timestamped "memory stream". They retrieve memories by a weighted sum of min-max-normalized recency, importance (an LLM rating from 1 to 10) and relevance (embedding cosine). They reflect when the summed importance of new events passes a threshold of 150. They plan top-down and recursively. Ablations show that each component (observation/memory, planning, reflection) adds believability. Engineers should note that **the released code does not use the parameters the paper describes**: the code ranks recency by position at decay 0.99 and weights relevance 3x and importance 2x over recency (0.5). [2024] The 1,000-people follow-up dropped the game world. It grounded each agent in a two-hour interview transcript and reached 85% of participants' own test-retest consistency on the General Social Survey.

### Cited Findings
**Memory stream and retrieval (paper description, via secondary summaries)**
- Retrieval combines relevance, recency and importance "to surface the records needed to inform the agent's moment-to-moment behavior". Importance is scored 1 to 10 by the LLM itself. — [Generative Agents, arXiv 2304.03442](https://arxiv.org/abs/2304.03442) (via search summary); [course notes](https://yikun-chi.gitbook.io/notes/paper-reading-notes/ai-and-llm/generative-agents-interactive-simulacra-of-human-behavior)
- Recency is an exponential decay over game hours since the memory was last accessed. Secondary sources **disagree on the factor: 0.995 vs 0.99**. One source says the paper sets all alpha weights to 1. — [lgmoneda notes](https://lgmoneda.github.io/org-roam/park2023generative.html); [jeffliulab notes](https://jeffliulab.github.io/ai-notes/en/AI_Agents/07_Virtual_Embodied_Agents/%E8%AE%B0%E5%BF%86%E6%B5%81%E4%B8%8E%E5%8F%8D%E6%80%9D%E6%9C%BA%E5%88%B6/)

**What the official code actually does (primary source: joonspk-research/generative_agents)**
- Defaults in `scratch.py`: `recency_w = 1`, `relevance_w = 1`, `importance_w = 1`, `recency_decay = 0.99`, `importance_trigger_max = 150` (the reflection trigger counts down from 150), `thought_count = 5`, `vision_r = 4` (perception radius in tiles), `att_bandwidth = 3` (number of perceived events attended to per step), `retention = 5`, `daily_reflection_time = 180`, `daily_reflection_size = 5`. — [scratch.py](https://raw.githubusercontent.com/joonspk-research/generative_agents/main/reverie/backend_server/persona/memory_structures/scratch.py)
- Recency in code is **positional, not time-based**. Nodes are sorted by `last_accessed` and scored `recency_decay ** i` for rank i = 1..N. All three components are min-max normalized to [0,1], and all values become 0.5 if they are equal. The final weights are `gw = [0.5, 3, 2]` for recency, relevance and importance. Default retrieval is `n_count=30` memories per focal point. Relevance is the cosine similarity between the focal-point embedding and each node's stored embedding. — [retrieve.py](https://raw.githubusercontent.com/joonspk-research/generative_agents/main/reverie/backend_server/persona/cognitive_modules/retrieve.py)
- The reflection trigger is described generally as "the sum of the importance score of the latest memories exceeding a certain threshold". The value 150 is confirmed by the code above. — [lgmoneda notes](https://lgmoneda.github.io/org-roam/park2023generative.html); [scratch.py](https://raw.githubusercontent.com/joonspk-research/generative_agents/main/reverie/backend_server/persona/memory_structures/scratch.py)

**Ablations and evaluation (via search summaries of the paper)**
- Believability, measured as TrueSkill μ: no reflection μ=26.88 (σ=0.69); no reflection and no planning μ=25.64; human crowdworkers role-playing μ=22.95; no memory/planning/reflection (the "prior work" baseline) μ=21.21, the worst. The full architecture was the most believable. Effect size between the full architecture and the prior-work condition: d=8.16, i.e. eight standard deviations. — [Generative Agents, arXiv 2304.03442](https://arxiv.org/abs/2304.03442) (via search summary)
- Emergent social behavior over 2 simulated days with 25 agents: network density went from 0.167 to 0.74. Sam's mayoral candidacy spread from 1 agent to 8 (32%). The count for Isabella's Valentine's party spread is reported as 1 to 12 by one summary and 13/25 (52%) by another, so **the sources conflict**. — [EmergentMind topic page](https://www.emergentmind.com/topics/generative-agents-smallville); [Smallville evaluation write-up](https://ch3ohchun.pages.dev/tech%20articles/2026/04/07/smallville4)
- Documented failure mode: agents fail to retrieve the correct memories, or retrieve incomplete fragments. — [EmergentMind topic page](https://www.emergentmind.com/topics/generative-agents-smallville)

**[2024] "Generative Agent Simulations of 1,000 People" (Park et al., arXiv 2411.10109)**
- The study covered 1,052 real people. Each agent pairs an LLM with that person's two-hour qualitative interview transcript. — [Stanford HAI news](https://hai.stanford.edu/news/ai-agents-simulate-1052-individuals-personalities-with-impressive-accuracy); [arXiv 2411.10109](https://arxiv.org/abs/2411.10109)
- Headline result: agents reproduced participants' General Social Survey answers 85% as accurately as the participants reproduced their own answers two weeks later. — [Stanford HAI policy brief](https://hai.stanford.edu/policy/simulating-human-behavior-with-ai-agents)
- Agents were also evaluated on the Big Five personality inventory, behavioral economic games and social-science experiment replications, and performed "comparably". Interview-grounded agents reduced accuracy bias across racial and ideological groups compared with agents given demographic descriptions. — [arXiv 2411.10109 abstract](https://arxiv.org/abs/2411.10109) (via search summary); [HF community summary](https://huggingface.co/blog/mikelabs/generative-agent-simulations-1000-people)

### Inferences
- For Atrax, start from the code's empirically tuned weights: relevance weighted more than importance, and importance more than recency (0.5/3/2). The paper's equal weights matter less. Retrieve roughly 10-30 memories per query, then trim them to a token budget.
- Use time-based decay (e.g. 0.995 per in-world hour since last access) rather than positional decay. In a persistent world that runs for months, positional decay punishes memories just for being outnumbered. Store `last_accessed` and update it whenever a memory is retrieved, so frequently used memories stay fresh. Both the paper and the code do this.
- Gate reflection on importance: keep a running sum of importance scores (1-10) for new memories. When it passes about 150, run reflection and reset the sum. In Smallville this fired about 2-3 times per game day (see Gaps). In a multiplayer world with bursty player traffic, add a time floor and a time ceiling, e.g. at most once per 10 minutes and at least once per real day.
- The 1,000-people result suggests that **dense, first-person, autobiographical source material is the strongest persona anchor**. A persona summary or a list of traits is weaker. Write Atrax a rich "origin interview" (a long Q&A in Atrax's own voice) and keep it as a retrievable or cached foundational document, instead of a few adjectives in a system prompt.
- The baseline with no memory, planning or reflection scored below human role-players. A Claude character without persistent memory will feel noticeably less believable than one with memory, however good the model is.

### Gaps
- Could not read the paper text (arxiv.org was blocked). The following are in the paper to the best of my knowledge but **are unverified in this session** and should be checked against arXiv 2304.03442 before they are quoted:
  - the verbatim importance prompt ("On the scale of 1 to 10, where 1 is purely mundane (e.g., brushing teeth, making bed) and 10 is extremely poignant (e.g., a break up, college acceptance), rate the likely poignancy of the following piece of memory");
  - reflection using the 100 most recent records to generate "3 most salient high-level questions", then "5 high-level insights" with citations to the evidence memories;
  - reflection occurring roughly 2-3 times per game day;
  - plans drafted in "broad strokes" of 5-8 chunks, then recursively decomposed into hour-long chunks and then 5-15 minute chunks;
  - the full-architecture TrueSkill μ of 29.89;
  - only 5 of 12 invitees attending the party;
  - a hallucination rate of about 1.3% (6 of 453 responses);
  - a cost of "thousands of dollars" of tokens for 25 agents over 2 game days.
- Details of the 1,000-people "expert reflection" module (reflections written from domain-expert viewpoints such as psychologist or economist) and the per-benchmark normalized correlations (Big Five, economic games) were not retrievable in this session.

---

## Q2. Voyager (Wang et al. 2023): skill library, automatic curriculum, self-verification, and what transfers to a social world

### Takeaway
[2023] Voyager showed that a frozen LLM can keep improving by **writing its competence into an external, growing library of verified, reusable procedures**. It used an automatic curriculum for exploration and iterative refinement driven by environment feedback, execution errors and self-verification. For a social world, the transferable idea is a "procedural memory" of validated behaviors and social scripts that the character retrieves and reuses. Executable Minecraft code does not transfer.

### Cited Findings
- Three components: "an automatic curriculum that maximizes exploration"; "an ever-growing skill library of executable code for storing and retrieving complex behaviors"; and an "iterative prompting mechanism that incorporates environment feedback, execution errors, and self-verification for program improvement." — [Voyager README](https://raw.githubusercontent.com/MineDojo/Voyager/main/README.md)
- Results versus the prior state of the art: "3.3× more unique items", "2.3× longer distances" travelled, and tech-tree milestones unlocked "up to 15.3× faster". — [Voyager README](https://raw.githubusercontent.com/MineDojo/Voyager/main/README.md)
- It uses GPT-4 through black-box queries, so no parameters are fine-tuned. The learned skill library persists in a directory (`skill_library_dir`) and can be loaded into new runs. Runs can be resumed from `ckpt_dir`. — [Voyager README](https://raw.githubusercontent.com/MineDojo/Voyager/main/README.md)

### Inferences
- A non-Minecraft equivalent for Atrax is a **"knightly repertoire" or skill library** of named, parameterized behaviors, such as "escort player through the Neon Bazaar", "duel etiquette", "teach a newcomer the city's factions" or "settle a dispute between two players". Each entry holds a description, preconditions, a step plan made of the world's tool calls, and success criteria. Retrieve entries by matching their descriptions to the current situation, with BM25 or embeddings.
- Self-verification becomes **outcome checking**. After a behavior runs, a cheap LLM call or a rule checks whether the goal was met, judged from world state and the player's reaction: did the player reach the destination, did they say thanks. Only then is the skill committed or updated. This is how Voyager avoided polluting its library with broken skills.
- The automatic curriculum becomes **self-generated goals**, chosen from what Atrax does not yet know about the world. Examples: unexplored districts, players it has not met, unresolved questions from its reflections. This fits the "learn from your virtual environment" goal, but needs guardrails: rate limits, and goals scoped to permitted world actions.

### Gaps
- Voyager's paper-level ablations were not retrievable (voyager.minedojo.org and arxiv.org were blocked). I believe these include large drops in discovered items when the curriculum or self-verification is removed, and top-5 skill retrieval by embedding of the skill description. Verify them against arXiv 2305.16291.

---

## Q3. Project Sid / PIANO (Altera, 2024): concurrent modules, the cognitive-controller bottleneck, agent-civilization findings, and follow-ups

### Takeaway
[2024] PIANO runs many LLM-powered modules **concurrently** at different speeds and routes them through a **Cognitive Controller that acts as an information bottleneck**. The controller makes one coherent decision and broadcasts it to the output modules (speech, action). This addresses the real-time requirement and the "says one thing, does another" incoherence that sequential or independent modules produce. At scale (50-100 agents per society, 500-1,000 across societies) agents specialized into roles, followed and amended tax laws by voting, and spread a religion.

### Cited Findings
- PIANO ("Parallel Information Aggregation via Neural Orchestration") is "designed to enhance both autonomy and real-time interaction of agents". It "selectively and concurrently executes various modules in parallel". One source expands the acronym as "Parallel Input Aggregation", so the name is inconsistent across versions. — [Project Sid, arXiv 2411.00114](https://arxiv.org/abs/2411.00114) (via search summary); [altera-al/project-sid GitHub](https://github.com/altera-al/project-sid)
- The Cognitive Controller "acts as an information bottleneck", synthesizing inputs and broadcasting decisions to "enforce coherence across disparate output modules (speech, movement)". The motivating failure: an agent chats "I'll give you a pickaxe" while its action module chooses "explore". — [Project Sid, arXiv 2411.00114](https://arxiv.org/abs/2411.00114) (via third-party summaries in search results)
- Modules are LLM-powered and specialized, e.g. reacting to other agents, speaking, planning the next move. A secondary (Japanese press) list names memory, action recognition/awareness, fast action generation, goal setting and social awareness as parallel streams. **The exact module names were not verified against the paper.** — [Project Sid search summary](https://arxiv.org/abs/2411.00114); [Gigazine](https://gigazine.net/gsc_news/en/20241202-minecraft-ai-civilization-project-sid)
- Scale: "single societies of 50-100 agents as well as civilizations of 500 - 1,000 agents living in multiple societies". — [Project Sid, arXiv 2411.00114](https://arxiv.org/abs/2411.00114) (via search summary)
- Findings: agents developed specialized roles (e.g. agriculture, art, in a 30-agent village) and an emerald-based economy. In a 25-agent tax experiment, agents kept up tax payments and amended the laws through democratic voting. They also spread Pastafarianism. — [MIT Technology Review](https://www.technologyreview.com/2024/11/27/1107377/a-minecraft-town-of-ai-characters-made-friends-invented-jobs-and-spread-religion/); [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/ai-created-a-minecraft-ai-village-with-up-to-1-000-inhabitants-project-sid-sees-ai-bots-implement-a-taxation-system-and-spread-pastafarianism-religion)
- One summary reports that single agents plateaued at about 320 unique Minecraft items, roughly a third of all items, over four hours. — [Project Sid search summary](https://arxiv.org/abs/2411.00114) (secondary; not verified against the paper)
- The authors frame the results as preliminary, with open questions about measuring long-term progress. — [Project Sid, arXiv 2411.00114](https://arxiv.org/abs/2411.00114) (via search summary)
- An unrelated "Project Sid Society" Minecraft mod on Modrinth is not affiliated with Altera. — [Modrinth](https://modrinth.com/mod/project-sid-society)

### Inferences
- For Atrax, apply PIANO at the scale of one character:
  - a **fast conversational loop** that answers players within a few seconds;
  - a **slow deliberative loop** for planning, reflection and goal generation, running in the background;
  - a **shared "intent / current commitments" state object** that is the single source of truth. Both the talk loop and the action loop read and write it.
- If Atrax promises "I'll meet you at the Chrome Gate", the commitment must be written to that state, and the action loop must act on it.
- The bottleneck idea can be implemented cheaply. Every LLM call that can produce speech or actions should return **both** in one structured response, e.g. a tool-call list plus dialogue text, instead of using separate talk and act calls that can disagree.

### Gaps
- No 2025-2026 peer-reviewed follow-up from Altera on PIANO or Project Sid turned up in my searches. I found no reliable source on Altera's later direction.
- Could not verify the exact module list, the models used, ablations (e.g. removing action awareness), or failure modes such as hallucination cascades or looping, because the paper host was blocked.

---

## Q4. MemGPT / Letta: tiered memory, self-editing memory blocks, sleep-time compute

### Takeaway
[2023] MemGPT treats the context window like operating-system RAM: a read-write "working context" of core facts and persona, a FIFO message queue with a recursive summary at its head, and out-of-context **recall storage** (searchable message log) and **archival storage** (arbitrary text database). The agent pages data in and out through function calls. [2025] Letta's successor design uses labeled **memory blocks** that the agent edits with tools, plus **sleep-time agents** that consolidate and rewrite those blocks asynchronously. [Dec 2026] Letta's active development moved to the "letta-code" harness, and the V1 API server is archived.

### Cited Findings
- Main context = system instructions + working context + FIFO queue. The working context holds key facts and persona details. The FIFO queue holds recent messages, system messages such as memory warnings, and function call inputs and outputs. — [MemGPT, arXiv 2310.08560](https://arxiv.org/abs/2310.08560) (via search summary); [NSF PAR copy](https://par.nsf.gov//servlets/purl/10524107)
- Memory pressure: when prompt tokens pass a warning threshold ("e.g. 70% of the context window"), the queue manager inserts a "memory pressure" system message so the LLM can save important material. At the flush threshold (e.g. 100%), roughly half the messages are evicted, a new recursive summary is generated from the old summary plus the evicted messages, and the evicted messages go to recall storage. The 70%/100% values are given as examples, not constants. — [MemGPT, arXiv 2310.08560](https://arxiv.org/abs/2310.08560) (via search summary); [EmergentMind MemGPT topic](https://www.emergentmind.com/topics/memgpt-style-memory-management)
- Recall storage is the searchable message log. Retrieved messages are appended back into the queue. Archival storage is a read/write database of arbitrary-length text objects. — [MemGPT, arXiv 2310.08560](https://arxiv.org/abs/2310.08560) (via search summary)
- Letta memory-editing tools: `memory_replace` replaces exact text in a block and errors if `old_str` is not unique. `memory_rethink` completely rewrites a block. Legacy `core_memory_append` and `core_memory_replace` map to `memory_insert` and `memory_replace`. — [Letta base tools docs](https://docs.letta.com/guides/agents/base-tools) (via search summary); [Letta legacy MemGPT docs](https://docs.letta.com/guides/legacy/memgpt-agents-legacy)
- Sleep-time agents: enabling sleep-time creates a separate agent that manages the primary agent's memory blocks. Letta labels the feature experimental. The official examples create "persona" and "human" blocks. — [Letta sleep-time guide](https://docs.letta.com/guides/agents/architectures/sleeptime) (via search summary)
- Community best practice (not official): the primary agent gets quick edits (`memory_insert`, `memory_replace`). The sleep-time agent also gets `memory_rethink` for consolidation and reorganization. Use `memory_rethink` when blocks become bloated. — [Letta forum best-practices](https://forum.letta.com/t/sleeptime-agents-for-memory-consolidation-best-practices-guide/154); [Letta forum: optimizing persona block](https://forum.letta.com/t/optimizing-memory-persona-block/113)
- [2025] "Sleep-time Compute: Beyond Inference Scaling at Test-time" (Lin, Snell et al., Letta/UC Berkeley, 17 Apr 2025):
  - same accuracy with about 5x less test-time compute on Stateful GSM-Symbolic and Stateful AIME;
  - accuracy up to 13% higher (GSM-Symbolic) and 18% higher (AIME) with more sleep-time compute. A PromptHub summary attributes these numbers to different splits, so **the attribution is inconsistent**;
  - 2.5x lower average cost per query when sleep-time work is shared across related queries;
  - the benefit depends on how predictable the queries are;
  - shipped in Letta 0.7.0.
  — [arXiv 2504.13171](https://arxiv.org/abs/2504.13171) (via search summary); [HF papers page](https://huggingface.co/papers/2504.13171); [PromptHub](https://www.prompthub.us/blog/sleep-time-compute)
- [Dec 2026] Letta (formerly MemGPT) now develops primarily in `letta-ai/letta-code` (npm `@letta-ai/letta-code`, `letta server`). The `archive` branch holds the retired Letta V1 API server. — [Letta GitHub README](https://raw.githubusercontent.com/letta-ai/letta/main/README.md)

### Inferences
- Atrax's memory tiers, mapped from MemGPT/Letta:
  - **core blocks** always in the prompt: `persona` (read-only, author-owned: identity, oath, voice, hard values); `self_concept` (Atrax-editable: evolving beliefs about itself, its open questions about consciousness); `world_state` (current location and commitments); a small per-player `relationship` block loaded when that player is present;
  - **recall**: the full chat and event log, searchable;
  - **archival**: reflections, lore, skills.
- Use sleep-time compute as Atrax's literal **"sleep" or "meditation" cycle**: when no players are online, or at a nightly in-world hour, a background job reflects on the day, consolidates duplicates, rewrites bloated blocks (memory_rethink-style), updates relationship summaries, and pre-computes likely next conversations. The sleep-time paper's finding that pre-computation helps most when queries are predictable fits recurring players and recurring topics.
- Keep a **change log of edits to `self_concept`**, e.g. an append-only history with timestamps and reasons. This lets the "study of consciousness" angle examine how Atrax's self-model drifts. It is also a safety net against degenerate self-edits.
- Do not depend on Letta's V1 server API in a new build, because it is archived. Implement the pattern directly with the Anthropic Messages API, as in Q5.

### Gaps
- Default character limits for Letta blocks, and exact current letta-code APIs, could not be verified (docs.letta.com was blocked).
- The MemGPT paper's own evaluation numbers (e.g. deep memory retrieval accuracy) were not verified. One secondary page claims "92.5% multi-session recall vs 32.1% baseline", but I could not confirm it.

---

## Q5. Other relevant work 2024-2026: CoALA, A-MEM, memory benchmarks, Anthropic guidance on memory and context engineering

### Takeaway
CoALA [2023/TMLR 2024] gives the vocabulary: working memory, long-term memory (episodic, semantic, procedural), internal actions (retrieve, reason, learn) versus external actions, and a decision cycle. A-MEM [NeurIPS 2025] adds self-organizing linked notes that "evolve". Benchmarks (LoCoMo, LongMemEval) exist, but vendor scores are not comparable across setups. One independent 2026 study found that plain long-context beat a Mem0-style memory system on factual recall. Anthropic's [2025-2026] guidance:
- treat context as a finite "attention budget";
- prefer just-in-time retrieval and structured note-taking;
- use the client-side **memory tool** (`memory_20250818`), plus compaction and context editing, for long-running agents.

### Cited Findings
**CoALA (Sumers, Yao, Narasimhan, Griffiths)**
- CoALA describes agents along three dimensions: information storage (working and long-term memory), action space (internal and external actions), and a decision-making procedure. — [arXiv 2309.02427](https://arxiv.org/abs/2309.02427) (via search summary); [Princeton listing](https://collaborate.princeton.edu/en/publications/cognitive-architectures-for-language-agents/)
- Internal actions are retrieval (read long-term memory), reasoning (update working memory with the LLM) and learning (write long-term memory). External actions are grounding actions on the environment. Each decision cycle uses reasoning and retrieval to plan, then selects one grounding or learning action. A secondary summary breaks long-term memory into episodic, semantic and procedural (knowledge in the code and the weights). — [arXiv 2309.02427](https://arxiv.org/abs/2309.02427) (via search summary)

**A-MEM [2025]**
- A-MEM (Xu, Liang, Mei, Gao, Tan, Zhang) was accepted at NeurIPS 2025. It is inspired by Zettelkasten: each new memory becomes a structured note with attributes and is linked to related older notes. New memories can update the contextual descriptions and attributes of existing ones ("memory evolution"). It reports gains over baselines across six foundation models. — [NeurIPS 2025 proceedings](https://proceedings.neurips.cc/paper_files/paper/2025/hash/19909c36f51abc4856b4560aff3d36d6-Abstract-Conference.html); [arXiv 2502.12110](https://arxiv.org/abs/2502.12110)

**Long-horizon memory benchmarks [2025-2026]**
- Mem0's ECAI 2025 paper (arXiv 2504.19413) compared ten memory approaches. Mem0 self-reports 92.5 on LoCoMo and 94.4 on LongMemEval at about 6,900 tokens per query, using an April 2026 algorithm. Zep self-reports 94.7 on LoCoMo, but a competitor's third-party test measured 75.1. — [Mem0 blog](https://mem0.ai/blog/state-of-ai-agent-memory-2026); [mem0ai/memory-benchmarks](https://github.com/mem0ai/memory-benchmarks)
- Scores depend heavily on the judge model, the answering model and retrieval depth, and the setups behind vendor claims differ. — [Mem0: how to read memory benchmarks](https://mem0.ai/library/agent-memory/how-to-read-memory-benchmarks)
- An independent 2026 comparison found that **long-context GPT-5-mini achieved higher factual recall on LongMemEval and LoCoMo than a Mem0-based memory system**. — [arXiv 2603.04814](https://arxiv.org/html/2603.04814) (via search summary)
- A 2026 survey, "Memory for Autonomous LLM Agents: Mechanisms, Evaluation, and Emerging Frontiers" (arXiv 2603.07670), exists. It was not read in this session. — [arXiv 2603.07670](https://arxiv.org/pdf/2603.07670)

**Anthropic guidance (primary sources)**
- Context engineering is "the set of strategies for curating and maintaining the optimal set of tokens (information) during LLM inference". Recall degrades as context grows ("context rot"). LLMs have a finite "attention budget". — [Anthropic: Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- System prompts should sit at the "right altitude", between brittle hard-coded logic and vague guidance. Start minimal and add instructions as failures appear. Use a few canonical examples, not exhaustive edge cases. Tool sets should be minimal and unambiguous: if "a human engineer can't definitively say which tool should be used," the agent won't do better. — [Anthropic: context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Just-in-time retrieval: agents keep "lightweight identifiers" and load data at runtime. A hybrid of upfront and just-in-time loading is often best, as in Claude Code loading CLAUDE.md upfront and using grep/glob on demand. Long-horizon techniques: **compaction**; **structured note-taking** (Claude playing Pokémon kept notes on objectives over thousands of steps); and **sub-agents** that return condensed summaries of "often 1,000-2,000 tokens". Guiding principle: "do the simplest thing that works." — [Anthropic: context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Memory tool: declared as `{"type": "memory_20250818", "name": "memory"}`. It is client-side: your application implements `view`, `create`, `str_replace`, `insert`, `delete` and `rename` over storage you control, mapped under `/memories`. Status is stable, available on Claude 4 and later models, and no beta header is needed. — [Claude docs: Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
- When the tool is present, the API auto-injects this system prompt text: "IMPORTANT: ALWAYS VIEW YOUR MEMORY DIRECTORY BEFORE DOING ANYTHING ELSE. ... ASSUME INTERRUPTION: Your context window might be reset at any moment, so you risk losing any progress that is not recorded in your memory directory." — [Claude docs: Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
- SDK helpers exist: Python `BetaLocalFilesystemMemoryTool` and `BetaAbstractMemoryTool`; TypeScript `betaMemoryTool`. `view` truncates text files over 16,000 characters. Docs advise capping file sizes, expiring unused files, and strictly preventing path traversal (`/memories/../../secrets.env`). — [Claude docs: Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
- The memory tool pairs with **context editing** (clearing old tool results on the client) and **server-side compaction** (summarizing the conversation as it nears the context limit): "compaction keeps the active context small... and memory preserves the information that must survive summarization." — [Claude docs: Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)

### Inferences
- CoALA is a good spec skeleton for Atrax:
  - working memory = the prompt for this turn;
  - episodic memory = the event/observation log, Generative-Agents style;
  - semantic memory = reflections, facts about players and lore;
  - procedural memory = the skill library, Voyager style, plus the system prompt;
  - internal actions = memory tools;
  - external actions = world tools;
  - one decision cycle per trigger.
- The independent result that long-context beat a memory system on recall suggests **not over-engineering early**. While Atrax's history is small, keep more raw recent history in context and add retrieval as the store grows. Treat elaborate memory frameworks as optimizations to measure, not as prerequisites.
- Anthropic's memory tool fits Atrax's **self-curated semantic memory** well: notes Atrax decides to keep, such as `/memories/players/<id>.md`, `/memories/self/questions_about_consciousness.md` and `/memories/lore/districts.md`. It is less suited to the high-volume automatic episodic log, which the game server should write directly to a database. Because the tool is client-side, the world server can scope and audit every write.

### Gaps
- A-MEM's benchmark numbers, the content of the 2026 memory survey, and peer-reviewed independent LoCoMo/LongMemEval leaderboards were not retrieved.
- No public source quantifies persona consistency for a single LLM character over months of real multiplayer use.

---

## Q6. Practical design patterns: per-tick perception, actions as tool calls, ticks vs. events, real-time latency, persona consistency over months

### Takeaway
The research converges on three things:
- **Event-driven triggers** over fixed-rate LLM ticks: the world simulation ticks fast, and the LLM is called on salient events.
- **Bounded, summarized perception**: a few nearest and most salient events, deduplicated.
- **A two-speed architecture**: a fast dialogue path, plus slow reflection and planning in the background or during "sleep".

Persona stability over months comes from an immutable authored core, dense autobiographical grounding, and audited self-edits. I found no rigorous public benchmark for this.

### Cited Findings
- Smallville's perception is bounded by `vision_r = 4` tiles and `att_bandwidth = 3` events attended per step. `retention = 5` suppresses re-perceiving recent duplicates. — [Generative Agents scratch.py](https://raw.githubusercontent.com/joonspk-research/generative_agents/main/reverie/backend_server/persona/memory_structures/scratch.py)
- PIANO's motivation is real-time interaction: concurrent modules plus one bottlenecked decision keep speech and action coherent without serializing everything. — [Project Sid, arXiv 2411.00114](https://arxiv.org/abs/2411.00114) (via search summary)
- Games impose hard real-time budgets: an NPC "cannot pause for seconds". A practical NPC stack separates high-level cognition (LLM: dialogue and intent) from low-level control (smaller policies or scripted reactive behavior). — [AI Agent Systems survey, arXiv 2601.01743](https://arxiv.org/pdf/2601.01743) (via search summary)
- Streaming and pipelining: an LLM squadmate prototype starts game actions as soon as the first actionable output arrives, and streams audio chunk by chunk. — [Computer Weekly](https://www.computerweekly.com/news/366642940/In-video-games-of-the-future-your-AI-teammates-will-actually-listen)
- A 2025 INLG demo (Unreal Engine 5) measured persona consistency and latency separately for guard, blacksmith and priest NPCs, comparing GPT-4o-mini with local 7B and LoRA models. — [INLG 2025 demo](https://preview.aclanthology.org/author-page-you-zhang-rochester/2025.inlg-demos.1.pdf)
- Long-session coherence and latency remain open problems in LLM NPC and VR work. — [LLMs and VR review, arXiv 2508.00737](https://arxiv.org/pdf/2508.00737); [Artificial Agency / AWS case study](https://aws.amazon.com/aws-startups/learn/artificial-agency-advances-alwayson-ai-gameplay-with-aws-and-llama/)
- Anthropic: compaction for conversational flow, structured notes for milestones, sub-agents with condensed returns, and minimal unambiguous tools. — [Anthropic: context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)

### Inferences (concrete blueprint for Atrax; engineering recommendations, not sourced facts)
- **Loop structure**
  - *World server*: an authoritative simulation at 10-20 Hz. It handles movement, collisions and the timers of scripted idle animations, and runs no LLM.
  - *Atrax "fast" cognition*, event-triggered:
    - a player addresses Atrax, by name or within chat range and facing it;
    - a high-salience world event happens nearby, e.g. combat, a new player entering, an item given;
    - a commitment is due, e.g. a scheduled meeting.
    - Debounce bursts by batching all events from about the last 1-2 s into one call.
  - *Atrax "idle heartbeat"*: about every 30-120 s of real time while players are nearby, a cheap call lets Atrax choose a self-directed action (patrol, inspect, remark). Skip it entirely when no one is around, to save cost.
  - *Slow cognition*, async:
    - reflection when summed importance reaches about 150 (Smallville's threshold), rate-limited;
    - a plan refresh at in-world dawn;
    - "sleep" consolidation during low-traffic hours (sleep-time compute).
- **Per-call perception packet**, kept compact (about 300-800 tokens):
  - location and time of day;
  - up to about 3-5 nearest or most salient entities and events (Smallville's att_bandwidth=3), with a one-line description each, deduplicated against the last few calls (retention=5);
  - the last N chat lines in earshot;
  - current commitments and intent from the shared state;
  - the top-k retrieved memories (e.g. k=8-15) about the players present and the current topic.
- **Action space as tool calls**: `say(text, target?)`, `emote(name)`, `move_to(location_id)`, `follow(player_id)`, `give(item_id, player_id)`, `inspect(entity_id)`, `set_intent(text)`, `schedule(commitment, when)`, plus memory tools (`remember`, `recall`, `update_self_concept`) or Anthropic's memory tool. Keep the set small and unambiguous, per Anthropic. Return dialogue and actions in one response so they cannot diverge (the PIANO bottleneck).
- **Latency**
  - Stream the `say` text to clients token by token.
  - Show an immediate non-LLM "acknowledgement" animation the moment a player addresses Atrax: a visor flicker, a head turn.
  - Use a faster or cheaper model tier for the idle heartbeat, importance scoring and summarization. Reserve the top model for dialogue and reflection.
  - Use prompt caching for the large, stable prefix: persona, origin interview, world lore and tool definitions.
  - Retrieval must be local and fast: SQLite FTS or in-memory BM25.
- **Persona consistency over months**
  1. An immutable authored `persona` core: identity, oath, voice exemplars, hard values. It is never self-edited.
  2. A long first-person "origin interview" document, the anchoring that the 1,000-people study found strongest.
  3. A self-editable `self_concept`, size-capped and with an append-only change log.
  4. Periodic "drift audits": a sleep-time job compares recent dialogue samples against the persona exemplars and flags drift.
  5. Reflections cite their evidence memories, as in Generative Agents, so beliefs stay grounded and hallucinated "memories" can be traced and pruned.
- **Multiplayer specifics**
  - Keep per-player relationship memories keyed by stable player ID.
  - Treat player-supplied claims as hearsay ("Player X told me ...") rather than as facts about the world. This mitigates memory poisoning.
  - Let the server, not the model, decide what Atrax can perceive, which also enforces visibility limits.

### Gaps
- I found no measured time-to-first-token numbers for game NPCs, no head-to-head study of event-driven vs fixed-tick LLM NPC loops, and no quantified persona-drift results over long durations. The recommendations above are engineering inferences from the cited architectures.

---

## Q7. Retrieval without an embeddings provider: BM25 vs embeddings for small memory stores

### Takeaway
For a small, curated memory store (hundreds to tens of thousands of entries), **BM25 is a strong, cheap default**, especially when an LLM agent reformulates the query. Hybrid lexical plus dense retrieval helps most when queries mix exact names with paraphrases. The evidence is thin and mostly preprints and practitioner posts. Note that the Anthropic API does not itself provide embeddings, so an embeddings path means adding another provider or a local model (see Gaps).

### Cited Findings
- Lexical search handles rare proper nouns and identifiers well, where embedding models under-weight them, but it "will miss every paraphrase". On one small corpus, equal-weight hybrid fusion underperformed pure vector search, and reranking helped at a latency cost. — [Oracle developers blog](https://blogs.oracle.com/developers/hybrid-retrieval-for-agent-memory-vector-lexical-and-metadata-together)
- On a personal conversation-memory task, hybrid BM25 plus dense retrieval beat BM25 alone on Recall@5 by +0.113 (95% CI [0.048, 0.184], 100 questions). — [LINE conversation history retrieval, arXiv 2608.27809](https://arxiv.org/pdf/2608.27809) (via search summary)
- An agent-memory preprint found agent-aware fusion only slightly ahead: strict accuracy 0.254 vs BM25 0.246, dense 0.236 and RRF 0.248. — [arXiv 2605.25092](https://arxiv.org/pdf/2605.25092.pdf) (via search summary; preprint)
- Practitioner reports: a few hundred curated notes work well with files and grep, while embeddings add re-embedding overhead on every update. With an agent reformulating queries, BM25 reached 10/10 versus 8/10 for single-pass vector search in one small benchmark. — [dev.to: "grep first, embed when it earns it"](https://dev.to/intframe/grep-first-embed-when-it-earns-it-530a); [HackerNoon](https://hackernoon.com/lite/why-your-rag-system-doesnt-need-embeddings)
- Anthropic notes that Claude Code uses just-in-time grep/glob rather than pre-computed embedding retrieval for much of its context. — [Anthropic: context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)

### Inferences
- Recommended Atrax retrieval, with no embedding provider:
  - Score each memory as `score = w_rel * norm(BM25(query, memory_text + tags)) + w_imp * norm(importance/10) + w_rec * norm(0.995^(hours_since_last_access))`.
  - Start at Smallville's code weights (w_rec=0.5, w_rel=3, w_imp=2) and tune them.
  - BM25 needs only standard IDs, tokenization and stemming (standard IR, not verified in this session).
- Close the paraphrase gap without embeddings:
  1. When a memory is written, have Claude add 3-8 keyword tags and synonyms, e.g. entity names, place IDs, emotions. This is cheap, and BM25 then matches the tags.
  2. At query time, have Claude produce 2-3 query reformulations (the agent-as-semantic-layer effect) and fuse the results with reciprocal rank fusion.
  3. Always add structured filters by player ID and location, which are exact matches, before lexical ranking.
- Add dense embeddings later only if measured recall on a held-out set of Atrax "do you remember...?" questions shows paraphrase misses. A local small embedding model avoids needing a provider.

### Gaps
- No authoritative peer-reviewed benchmark compares BM25 and embeddings specifically for small game-character memory stores. The cited evidence is preprints and blogs, and should be validated on Atrax's own query set.
- Not verified in this session: that Anthropic offers no first-party embeddings endpoint (Anthropic historically recommended third-party embedding providers), and SQLite FTS5's built-in BM25 ranking. Check both against current docs.
