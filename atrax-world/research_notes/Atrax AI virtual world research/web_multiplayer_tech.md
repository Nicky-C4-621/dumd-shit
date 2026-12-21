# Tech stack for a persistent, extensible, multiplayer 3D browser world (Node.js server), as of December 2026

Scope: a small team building a cyberpunk-fantasy world (neon city plus magic) where human players join from a browser and talk to an AI-driven knight NPC ("Atrax"). Research date: 2026-12-21.

Method note: a few primary hosts could not be fetched from this research sandbox (colyseus.io, docs.colyseus.io, developer.valvesoftware.com, fly.io returned DNS failures). For those, the claims below come from search-engine snippets of the official pages. They are cited to the official URL and marked "(via search snippet)". Re-check them directly before relying on exact numbers.

---

## 1. Rendering: which engine, WebGPU status, the neon look on a budget, performance budgets

### Takeaway
Three.js (r187, 30 Oct 2026) is the default pick for a small JS/TS team. It now centres on `WebGPURenderer`, which falls back automatically to WebGL 2, and on the TSL node-shader language. The catch: custom `ShaderMaterial`/`onBeforeCompile` code does not work on that renderer. WebGPU is on by default in Chrome/Edge (desktop plus most Android), Safari 26 (macOS/iOS/iPadOS/visionOS) and Firefox (Windows, Apple-Silicon macOS). Firefox on Linux and Android, Samsung Xclipse GPUs, and pre-26 Apple devices still lack it, so a WebGL 2 fallback is required. A neon city is cheap to fake with emissive materials, bloom, fog and instancing. The real constraint on low-end devices is the draw-call count (about 100-200 per frame), not the polygon count.

### Cited Findings
**Engine versions and features (2026)**
- Latest three.js is r187, published 30 Oct. The r187 notes cover WebGPURenderer fixes, parallel pipeline compilation in `compileAsync()`, depth-only render targets, `ProxyNodeMaterial`, `FrustumArray` support on WebGL, and BatchedMesh fixes. r186 (24 Sep) added `compileComputeAsync()`, `DirectRenderPipeline`, MSAA for WebXR, WebGL SunLight with cascaded shadow maps, and better tree-shaking of TSL. r185 (1 Jul) added WebXR support on WebGPURenderer and "Full `InstancedMesh` support with render bundles" — [three.js GitHub releases](https://github.com/mrdoob/three.js/releases)
- r187 is dated October 30, 2026 and listed as stable. Per a third-party changelog it "adds WebXR on WebGPURenderer and clustered lighting". The official release-page fetch did not show clustered lighting in its truncated notes, so treat the clustered-lighting claim as unconfirmed. r184 (16 Apr 2026) made `compileAsync()` non-blocking and let node materials run on WebGLRenderer through a compatibility layer. r186 removed the TSL export `viewportResolution` (use `screenSize`) — [Utsubo: Three.js r187 changelog & 2026 releases](https://www.utsubo.com/blog/threejs-2026-what-changed); [Wikipedia: Three.js](https://en.wikipedia.org/wiki/Three.js)
- TSL is imported from `three/tsl` and the renderer from `three/webgpu`. WebGPURenderer does not support `ShaderMaterial`, `RawShaderMaterial` or `onBeforeCompile` on either backend, so custom GLSL must be ported to TSL — [Utsubo: WebGPU migration guide](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)
- One analysis of r187 found that "eight in ten changed lines in the core were on the side of the new WebGPU renderer", a sign of where maintainer effort is going — [sirocco18: Measuring three.js r187](https://sirocco18.jp/journal/en/threejs-r187.html)
- Babylon.js 9.0 shipped on 26 March 2026 with clustered lighting, particle flow maps, volumetric lighting, a Frame Graph system, a geospatial camera, 3D Tiles, and a "Large World Rendering / Floating Origin" system. OpenPBR (alpha) and dynamic IBL shadows came in a follow-up post. Point releases continued at least to 9.29.0 — [Windows Developer Blog: Announcing Babylon.js 9.0](https://blogs.windows.com/windowsdeveloper/2026/03/26/announcing-babylon-js-9-0); [Part 3: OpenPBR & engine updates](https://blogs.windows.com/windowsdeveloper/2026/04/02/part-3-babylon-js-9-0-openpbr-and-additional-engine-updates/); [GameDev.net 9.26 release note](https://gamedev.net/news/babylonjs-9260-released-r5640/)
- PlayCanvas engine 2.x had a steady 2026 cadence focused on WebGPU and Gaussian splats. v2.19.0 (June 2026) added a compute-based WebGPU splat renderer, which PlayCanvas reports as about 5.7x faster on large desktop scenes and about 2x on mobile versus WebGL 2. PlayCanvas puts WebGPU coverage at "about 85% of users", with WebGL 2 as the fallback. v2.23.0 added splat budgets and sort-free stochastic rendering on WebGPU. Releases had reached at least v2.24.2 — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-webgpu-and-streaming-bring-huge-performance-wins); [cgworld](https://cgworld.jp/flashnews/01-202606-SuperSplat.html); [radiancefields v2.23.0](https://radiancefields.com/playcanvas-engine-v2.23.0-returns-gaussian-splat-lod-to-distance-only-selection); [playcanvas@2.24.2 README](https://cdn.jsdelivr.net/npm/playcanvas@2.24.2/README.md)

**WebGPU browser support (gpuweb implementation-status wiki, last edited 2 Oct 2026)**
- Chrome/Chromium desktop (Mac, Windows x86/x64, ChromeOS): shipped in 113. Android: Qualcomm/ARM/Intel GPUs on Android 12+ since 121, and Imagination GPUs on Android 16+ since 139. Samsung Xclipse and other GPUs are still TBD. Linux: Intel Gen12+ since 144 and NVIDIA on Wayland since 147, other configurations behind a flag. Windows ARM64 is behind a flag — [gpuweb wiki: Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Firefox: Windows since 141 (July 2025). Apple-Silicon macOS since 145 on macOS 26+, and since 147 on all macOS versions. Intel macOS and Linux are Nightly-only (Mozilla expects Linux in 2026). Android is behind a flag and off by default — [gpuweb wiki](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status); [Wikipedia: WebGPU](https://en.wikipedia.org/wiki/WebGPU)
- Safari 26 (Sept 2025) enables WebGPU by default on macOS Tahoe 26, iOS 26, iPadOS 26 and visionOS 26. Devices that cannot update to 26 do not get it, and all iOS browsers use WebKit — [gpuweb wiki](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status); [threejsresources: WebGPU browser support (Nov 2026)](https://threejsresources.com/webgpu/browser-support)
- Adoption gap: one 2026 study headline says "84% of browsers can, 0.004% of loads do" submit WebGPU work. This is a secondary source; its method was not verified — [Enterno.io WebGPU adoption 2026](https://enterno.io/en/s/research-webgpu-adoption-browsers-2026)

**Neon / cyberpunk look techniques**
- three.js `BloomNode` (WebGPU/TSL post-processing) docs: for selective bloom, "use the `emissive` material property to control which objects should contribute to bloom or not. This can be achieved via MRT". It is imported from `three/addons/tsl/display/BloomNode.js` — [three.js docs: BloomNode](https://threejs.org/docs/pages/BloomNode.html)
- Typical TSL wiring is `pass(scene, camera)`, then `bloom(scenePassColor)`, then adding the result to the scene colour on the pipeline output. A three.js forum note says `RenderPipeline` replaced `PostProcessing` in r183. There is an official `webgpu_postprocessing_bloom_emissive` example — [three.js forum: WebGPU bloomNode grain](https://discourse.threejs.org/t/how-to-remove-webgpu-bloomnode-grain/72711); [forum: selective bloom](https://discourse.threejs.org/t/is-there-a-selective-bloom-pass-other-than-the-threejs-example/60155)
- `BatchedMesh` (three.js r159+) batches different geometries that share a material into one draw call. r185 added full `InstancedMesh` support with render bundles on WebGPU — [jvinhit three.js performance & instancing](https://jvinhit.github.io/blog/threejs-08-performance-and-instancing/); [three.js releases](https://github.com/mrdoob/three.js/releases)

**Performance budgets**
- PlayCanvas optimization guidelines give 100-200 draw calls as a rough target for low-end mobile — [PlayCanvas user manual: optimization guidelines](https://developer.playcanvas.com/user-manual/optimization/guidelines/)
- A 2026 three.js WebGPU-focused guide targets fewer than 100 draw calls per frame — [Utsubo: 100 Three.js tips (2026)](https://www.utsubo.com/blog/threejs-best-practices-100-tips)
- Use instancing for repeated shapes and merging for static, varied layouts. Low FPS with simple geometry usually means too many draw calls, so check `renderer.info.render.calls` — [jvinhit](https://jvinhit.github.io/blog/threejs-08-performance-and-instancing/). In one case study, instancing plus merging cut draw calls from 387 to 42 and raised mobile FPS from about 10 to about 30 (anecdotal) — [three.js forum: cutting draw calls with InstancedMesh](https://discourse.threejs.org/t/cutting-webgl-draw-calls-with-instancedmesh-and-explicit-geometry-disposal/97954)

### Inferences
- **Recommendation: three.js r18x with `WebGPURenderer` from day one, writing every custom shader in TSL** (no GLSL `ShaderMaterial`). The same code then runs on WebGPU and on the automatic WebGL 2 fallback, which is mandatory given the Android, Firefox-Linux and older-iOS gaps. Babylon.js 9 is the stronger "batteries-included" choice: built-in clustered/volumetric lighting, frame graph, floating origin, an editor and a physics integration. Pick it if the team prefers an opinionated engine over assembling parts. PlayCanvas is best if the team wants its hosted visual editor or Gaussian-splat environments.
- Why three.js for this project: the largest ecosystem of examples, AI-assisted coding fluency, React Three Fiber if wanted, and a TSL bloom that handles neon-by-emissive selectively.
- A cheap neon recipe (engineering judgement, not individually sourced):
  - dark, low-albedo base materials plus high-intensity emissive strips and signs that drive selective bloom;
  - exponential fog in a magenta/teal tint to hide draw distance;
  - procedural buildings as a few box modules, `InstancedMesh` or `BatchedMesh` per material, with per-instance colour and emissive tint;
  - rain as one instanced quad set or GPU points animated in the vertex shader (TSL compute on WebGPU);
  - baked lighting and environment maps instead of many dynamic lights, plus a small number of animated lights for magic effects;
  - cap `devicePixelRatio` at about 1.5 on mobile, and use half-resolution bloom.
- Starting budget for a low-end laptop or phone: 60 fps target (30 fps acceptable on phones), fewer than 150 draw calls, under about 500k visible triangles, at most one shadow-casting light (or none on mobile), compressed textures (KTX2/Basis), and Draco/meshopt-compressed glTF. Treat these as starting points to profile against, not sourced limits.

### Gaps
- Could not confirm from the official release page whether "clustered lighting" landed in three.js r187 (the third-party changelog says yes, the truncated official notes do not show it).
- No authoritative 2026 cross-engine benchmark (three.js vs Babylon vs PlayCanvas) was found.
- No official three.js mobile performance budget exists. The figures above are engine-vendor or community rules of thumb.
- Exact current WebGPU global-usage percentage on caniuse was not fetched (the PlayCanvas "~85%" and Enterno "84%" figures are vendor or secondary).

---

## 2. Networking: authority model, tick rates, prediction and interpolation, state sync, interest management, libraries, transports, formats

### Takeaway
Use an authoritative Node server with a fixed simulation tick. Clients send inputs, the server simulates and broadcasts snapshots or deltas, and clients interpolate remote entities from a small buffer while predicting their own avatar. For a social or exploration world (not a twitch shooter), WebSockets over TCP are sufficient. Colyseus 0.17 (Feb 2026) is the most complete Node option: binary schema state sync with per-client `StateView` filtering, rooms, matchmaking, and auto-reconnect. WebTransport is now supported in all major browsers (Safari since 26.4), but server-side Node support is still immature.

### Cited Findings
**Synchronization models (Glenn Fiedler, Gaffer On Games)**
- Snapshot interpolation: the sender transmits the visual state of every object, and the receiver buffers snapshots and interpolates between them. The cost is bandwidth. Lost snapshots are tolerable because "we can just skip past it and interpolate towards a more recent snapshot in the interpolation buffer". Interpolation adds delay on top of network latency, which is why the send rate gets pushed up — [Gaffer On Games: Snapshot Interpolation](https://gafferongames.com/post/snapshot_interpolation)
- Snapshot compression: reduce per-field precision (quantization), then delta-encode each snapshot against a baseline the receiver has acknowledged (e.g. "snapshot 110 encoded relative to snapshot 100") — [Gaffer On Games: Snapshot Compression](https://www.gafferongames.com/post/snapshot_compression/)
- State synchronization: both sides simulate and the sender also sends non-visual state such as velocity, which lowers bandwidth. Fiedler calls it "an approximate and lossy synchronization strategy". Deterministic lockstep is the third model in the series — [Gaffer On Games: State Synchronization](https://new.gafferongames.com/post/state_synchronization/); [Networked Physics series](https://gafferongames.com/categories/networked-physics/)

**Colyseus (Node authoritative room framework)**
- Colyseus 0.16 (Feb 2025) introduced `StateView`, a per-client view of state that replaces the removed `@filter()` decorators; the docs note it "isn't yet optimized for large datasets". It also added experimental WebTransport support and removed `getAvailableRooms()` from the SDKs — [Colyseus blog: 0.16 is here](https://colyseus.io/blog/colyseus-016-is-here/); [Migrating to 0.16](https://docs.colyseus.io/migrating/0.16) (via search snippet)
- Colyseus 0.17 (Feb 2026) brought:
  - client auto-reconnect after abnormal closures that preserves callbacks and state listeners (`onReconnect()`);
  - a unified `defineServer()` API and typed HTTP routes validated with Zod;
  - an embedded debug inspector (`@colyseus/sdk/debug`) and `QueueRoom` for queue matchmaking;
  - multiple `onMessage()` handlers per message type;
  - `@colyseus/schema` moved to v4, and the frontend package renamed from `colyseus.js` to `@colyseus/sdk`.
  Sources: [Colyseus blog: 0.17 is here](https://colyseus.io/blog/colyseus-017-is-here/); [Migrating to 0.17](https://docs.colyseus.io/migrating/0.17) (via search snippet)
- Client SDKs beyond JS (e.g. Defold, Construct) gained `room.ping()` and `client.getLatency()` in the 0.17 cycle — [colyseus-defold releases](https://github.com/colyseus/colyseus-defold/releases); [Construct 3 Colyseus SDK versions](https://www.construct.net/en/make-games/addons/111/colyseus-multiplayer-sdk/versions)

**WebSocket server libraries**
- uWebSockets.js claims to be 10-30x faster than `ws` and claims 100-400 MB of user-space memory for a million WebSockets (vendor claims). Evil Martians' independent benchmark of five Node WebSocket servers found uWebSockets.js "stayed the leanest per connection" but needed seconds to recover from a reconnect storm — [Evil Martians: benchmarking 5 WebSocket servers for Node.js](https://evilmartians.com/chronicles/choose-your-fighter-benchmarking-5-websocket-servers-for-nodejs); [uWebSockets.js (best-of-web summary)](https://best-of-web.builder.io/library/uNetworking/uWebSockets.js)
- Socket.IO's own memory-usage docs compare a uWebSockets.js-backed server against plain `ws` (test setup: Node v20.3.0, uWebSockets.js 20.33.0, ws 8.11.0) — [Socket.IO docs: memory usage](https://socket.io/docs/v4/memory-usage). A Node 24 benchmark found the uWS-backed Socket.IO server most stable overall, with Bun lowest on memory — [DEV: Benchmarking Socket.IO servers](https://dev.to/sahaj-b/benchmarking-socketio-servers-4n9k)
- One production team cut per-server memory to 1 GiB after switching to uWebSockets.js — [mattkrick: reduce socket server memory footprint with uWebSockets.js](https://github.com/mattkrick/blog/blob/main/data/blog/reduce-socket-server-memory-footprint-with-uWebSockets.js.mdx)

**UDP-like transports**
- geckos.io is real-time client/server communication "over UDP using WebRTC and Node.js". v3 is based on `node-datachannel`, is ESM, and requires Node >=16. It uses DataChannels for unordered, unreliable delivery. Servers must open a UDP port range (docs example: 1025-65535/udp), and production use should run your own STUN/TURN servers — [geckos.io GitHub](https://github.com/geckosio/geckos.io); [@geckos.io/client npm](https://npmjs.com/package/@geckos.io/client)
- WebTransport per caniuse: Safari and iOS Safari are supported from 26.4 (March 2026) through 27.x, which makes it supported across all major engines. A March 2026 TestMu page saying "not supported on Safari" predates 26.4 and is stale — [caniuse: WebTransport](https://caniuse.com/webtransport); [TestMu (stale)](https://www.testmuai.com/learning-hub/webtransport-browser-support/)

### Inferences
- **Recommended model for the Atrax world:**
  - Server-authoritative, fixed tick of 20 Hz for simulation and 10-20 Hz for state broadcast. A walk-and-talk world doesn't need 60 Hz.
  - Clients send input intents (move vector, jump, interact, chat) with a sequence number. The server validates them (speed caps, collision, cooldowns).
  - The local player uses client-side prediction plus reconciliation: replay unacknowledged inputs after each authoritative update.
  - Remote players and NPCs (Atrax) use snapshot interpolation with about 100 ms of buffer, i.e. 2-3 snapshots at 20 Hz.
  - This follows the Gaffer patterns cited above.
- **State sync:** with Colyseus, the `@colyseus/schema` binary delta patches handle delta encoding automatically (from general knowledge of Colyseus; not re-verified this session because the docs host was blocked). Use `StateView` for area-of-interest per client. Keep large or static data (zone geometry, item catalogs) out of synced state and load it as static JSON/glTF over HTTP/CDN.
- **Interest management:** a uniform spatial grid (e.g. 32 m cells) on the server. Each client subscribes to its cell and its 8 neighbours, and only entities in those cells go into its `StateView` or snapshot. Chat uses a radius ("say") vs zone-wide ("shout") channel.
- **Library choice:**
  - Colyseus if you want rooms, matchmaking, reconnection and schema sync out of the box (fastest path for a small team).
  - Raw `ws` (or uWebSockets.js for higher connection counts) plus your own binary protocol if you want full control and minimal dependencies.
  - Socket.IO is fine for chat or lobby, but adds framing overhead and is not designed for game-state sync.
  - geckos.io/WebRTC adds UDP-port and TURN operational burden that a social RPG-like world doesn't need.
  - WebTransport: watch it, but don't depend on it yet, because Node lacks a mature built-in WebTransport server (see Gaps).
- **Message formats:** JSON for low-rate, human-debuggable messages (chat, AI dialogue, inventory actions). Binary for high-rate state: Colyseus schema, or a hand-rolled `DataView` layout with quantized positions such as int16 cm offsets per cell and a uint16 angle. MessagePack is a reasonable middle ground (no schema, roughly 30-50% smaller than JSON for numeric-heavy payloads — general knowledge, not sourced here). FlatBuffers is overkill unless you share schemas with native clients.
- The LLM-driven knight is latency-tolerant (responses take seconds), so its dialogue should travel as normal reliable chat or event messages, possibly streamed token by token, separate from the movement snapshot stream.

### Gaps
- Valve's Source Multiplayer Networking article (classic figures such as the default 100 ms interpolation delay and tick/update rates) could not be fetched because developer.valvesoftware.com was blocked in this sandbox. The specific numbers were not re-verified.
- No current (2026) source was found for production-ready WebTransport server support in Node.js. Libraries such as `@fails-components/webtransport` exist, but their maturity was not verified.
- No 2026 head-to-head benchmark of JSON vs MessagePack vs FlatBuffers for game state in JS was found.
- Current Socket.IO version number (4.x line) and changelog were not verified this session.

---

## 3. Persistence and scale: world state, character memory, rooms/sharding, players per Node process

### Takeaway
A single Node process comfortably serves hundreds and, for light workloads, low thousands of concurrent WebSocket players. The ceiling is set by game-loop CPU and outbound state volume, not by connection count. For a small world, start with one process, a few rooms (zones), Postgres (or SQLite for a single-box deployment) for durable state and the AI knight's long-term memory, and add Redis only when you scale beyond one process.

### Cited Findings
- The Colyseus FAQ says max CCU "will vary according to how CPU-intensive your game loop is, and how much traffic your server is sending back to the clients" (no fixed number). Older FAQ versions assumed the cheapest cloud server could hold about 1024 connections — [Colyseus FAQ](https://docs.colyseus.io/faq) (via search snippet); [0.13 FAQ](https://0-13-x.docs.colyseus.io/faq/)
- Production case study ("Cryptic Killer"): a single server "can comfortably support up to 5,000 concurrent users", and the team capped each server at 500 CCU to protect player experience — [Colyseus success story: Unboxing the Cryptic Killer](https://colyseus.io/success-stories/unboxing-the-cryptic-killer/) (via search snippet)
- Community reports: one developer "struggle[s] to go beyond 3500 concurrent users with a simple idle lobby load test". Another tested a t2.micro (1 vCPU, 1 GB) with 2x200 simulated players — [Colyseus forum: Maximum concurrent connections](https://discuss.colyseus.io/post/1223); [Colyseus forum: io-type game CCU test](https://discuss.colyseus.io/topic/374/io-type-game-ccu-test)
- Colyseus load-test guidance: run at most one load-test process per CPU core and keep the load generator on a separate machine from the server — [Colyseus docs: load testing](https://docs.colyseus.io/tools/loadtest) (via search snippet)
- uWebSockets.js is markedly leaner per connection than alternatives (Evil Martians benchmark) — [Evil Martians](https://evilmartians.com/chronicles/choose-your-fighter-benchmarking-5-websocket-servers-for-nodejs)
- AI Town (a reference for AI-agent worlds) stores agent memories as embeddings, with vector search provided by Convex. Its default embedding model is `mxbai-embed-large` via Ollama, and the vector dimension follows the embedding model — [a16z-infra/ai-town](https://github.com/a16z-infra/ai-town)

### Inferences
- **Recommended data layout:**
  1. **In memory (authoritative, per room):** live entity state (positions, HP, buffs) in the room or ECS world. It is never written to the database every tick.
  2. **Postgres (or SQLite + WAL on a single VPS):**
     - accounts, characters, inventories and world-object state;
     - checkpoints flushed every 30-60 s and on logout or room dispose;
     - an append-only `events` log (chat, quests, Atrax interactions) for replay and analysis — valuable for a "study of the AI" project.
  3. **Atrax memory:**
     - a `memories` table (id, timestamp, speaker, text, importance, embedding vector) using pgvector, or `sqlite-vec` for SQLite;
     - plus periodic "reflection" summaries, after the Generative Agents pattern that AI Town follows.
     - Retrieval combines recency, importance and similarity, and results are injected into the prompt.
  4. **Redis:** only when there is more than one process or machine: pub/sub for cross-room chat, presence, and room discovery. Colyseus supports Redis-backed presence and driver for multi-process deployments (general knowledge; docs host blocked this session).
- **Sharding:** split the world into zone rooms, e.g. "Neon Market", "Arcane Undercity", "Knight's Spire". Each room runs its own tick. Players transfer between rooms at zone portals, and Atrax lives in one room at a time (or one "brain" service with an avatar per room). Instance a zone when it exceeds a soft cap of about 50-100 players for social visibility.
- **Capacity planning:** with 20 Hz ticks, a 10 Hz broadcast and interest management, a 1-vCPU Node process should handle on the order of a few hundred active players for a social world. Benchmark with the Colyseus load-test tool or a custom bot harness before trusting any number. LLM calls are I/O-bound (awaited HTTP), so they don't block the tick if they're fully async and rate-limited.

### Gaps
- No authoritative, recent "players per Node process" benchmark for a 3D social world specifically. The figures above come from Colyseus case studies and forum posts.
- Colyseus' current scalability docs (Redis presence/driver, multi-process) could not be fetched directly this session.
- pgvector and sqlite-vec versions and status in 2026 were not researched here (likely covered by an adjacent researcher on AI memory).

---

## 4. Extensibility: plugin/mod architecture, data-driven content, ECS libraries, hot reload

### Takeaway
To keep the world growing, separate engine code from content. Put zones, NPCs, items, spells and quests in versioned JSON/YAML data files validated by schemas (e.g. Zod). Behaviour goes into small server-side "system" modules registered through a plugin interface. A lightweight ECS (bitECS 0.4 for performance, or Miniplex for developer ergonomics) gives a clean way to add components without touching existing code.

### Cited Findings
- bitECS (v0.4.0 docs) is "Zero dependencies | Node or browser | ~5kb minzipped", a minimal data-oriented library built on typed arrays — [bitECS 0.4.0 README](https://cdn.jsdelivr.net/npm/bitecs@0.4.0/README.md); [bitECS GitHub](https://github.com/mozilla/bitecs)
- Miniplex: entities are normal JavaScript objects. It has no built-in notion of systems and does no scheduling of its own; its emphasis is developer experience — [miniplex GitHub](https://github.com/jure/miniplex); [@miniplex/core npm](https://www.npmjs.com/package/@miniplex/core)
- In a cross-library benchmark, bitECS scored about 335k ops/s (packed_5) and 431k ops/s (frag_iter), versus Miniplex at about 109k and 20k. Miniplex did better on add/remove — [ecs-benchmark](https://github.com/bytro/ecs-benchmark). One author documents caveats with these benchmarks and why they chose an archetype ECS instead — [DEV: Archetype ECS in TypeScript](https://dev.to/grzott/archetype-ecs-in-typescript-why-i-didnt-use-bitecs-or-miniplex-22cb)
- Babylon.js users have discussed pairing the engine with an ECS — [Babylon forum: Babylon meets ECS](https://forum.babylonjs.com/t/babylon-meets-ecs/38716)
- Colyseus 0.17 adds Zod-validated typed HTTP routes, so the same schema-validation approach can cover content APIs — [Colyseus 0.17 blog](https://colyseus.io/blog/colyseus-017-is-here/) (via search snippet)

### Inferences
- **Suggested architecture:**
  - `content/zones/*.json` (layout seeds, spawn points, ambient light/fog colours, portals), `content/npcs/*.json` (including Atrax's persona file and allowed tools), `content/items/*.json`, `content/spells/*.json`.
  - Each type has a Zod schema, checked in CI and at load.
  - A `ContentRegistry` on the server loads these at boot. In development, it watches the directory (`chokidar` or `fs.watch`) and hot-swaps entries, then pushes a `content:update` message so clients reload assets without a server restart.
- **Plugins:** a plugin is a module exporting `{ id, components, systems, messageHandlers, contentTypes }`. The server registers them in a deterministic order, so a new feature (a racing mini-game, a spell school, a hacking puzzle) becomes a new plugin folder plus content files.
  - Keep untrusted user-generated mods off the server. If player-authored content is ever allowed, restrict it to data (validated JSON) or sandbox scripts (e.g. in a separate isolate or worker) with no network or file access.
- **ECS choice:**
  - Miniplex, or plain objects with a tiny ECS, for under about 5k entities and fast iteration.
  - bitECS if the server simulates many entities (crowds, projectiles, rain colliders) or if you want compact binary serialization of typed-array components for networking.
  - Note that Colyseus schema classes are a separate state model. Many Colyseus games keep schema as the network view and run logic on plain classes or an ECS, mirroring into schema each tick.
- **Shared code:** a `shared/` TypeScript package with message types, constants, content schemas and pure movement and collision functions, used by both the client (prediction) and the server (authority). This is critical for reconciliation correctness.

### Gaps
- No 2026 data found on Koota (pmndrs) or Becsy maturity or performance; searches returned nothing.
- No sourced survey of plugin/mod architectures specific to web games was found. The architecture above is engineering judgement.

---

## 5. Security: server authority vs cheating, chat rate limiting, XSS sanitization, auth

### Takeaway
Treat every client message as untrusted input. The server owns movement validation, combat, inventory and all LLM calls. Render all user and AI text with `textContent` or a framework's escaped text nodes, never `innerHTML` (DOMPurify only if rich HTML is truly needed). Rate-limit chat and AI-knight interactions per connection and per account, and keep the Anthropic API key only in server environment secrets.

### Cited Findings
- OWASP: `.textContent` "is a Safe Sink and will automatically HTML Entity Encode". It is safe for plain text in the DOM but does not protect other contexts (HTML attributes, event handlers, URLs), and must not be used to set untrusted `<script>`/`<style>` content — [OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html); [OWASP Web Frontend Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Web_Frontend_Security_Cheat_Sheet.html)
- OWASP recommends DOMPurify (or the Sanitizer API) when HTML must be preserved, with the pattern `el.innerHTML = DOMPurify.sanitize(userHtml)` — [OWASP Web Frontend Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Web_Frontend_Security_Cheat_Sheet.html); [OWASP DOM Clobbering Prevention](https://cheatsheetseries.owasp.org/cheatsheets/DOM_Clobbering_Prevention_Cheat_Sheet.html)
- Trusted Types can lock down DOM-XSS sinks in SPAs — [web.dev: Trusted Types](https://web.dev/i18n/es/trusted-types/); [Auth0: Securing SPAs with Trusted Types](https://auth0.com/blog/securing-spa-with-trusted-types/)
- AI Town makes auth optional via Clerk, an example of third-party OAuth for an AI world — [a16z-infra/ai-town](https://github.com/a16z-infra/ai-town)
- geckos.io production guidance requires your own STUN/TURN and open UDP ranges. This adds attack surface and operational burden compared with plain WSS — [geckos.io GitHub](https://github.com/geckosio/geckos.io)

### Inferences
- **Server authority checklist:**
  - Clamp the per-tick movement delta to max speed times dt, and reject teleports.
  - Run collision against server-side navmesh or colliders.
  - The server computes all damage, loot and spell cooldowns.
  - Clients never send "I have item X".
  - Message schema validation (Zod) on every inbound message, with drop and kick on malformed data.
  - Cap message size (e.g. 4 KB) and messages per second per socket (token bucket, e.g. 20 msg/s for inputs).
- **Chat:**
  - Token-bucket limit, e.g. 1 message/s with a burst of 5, and a 280-500 character cap.
  - Strip control and zero-width characters, apply a profanity/abuse filter, and give players mute/report tools.
  - Render as text nodes. For in-world 3D speech bubbles, use canvas or SDF text (which never touches HTML) or escaped DOM overlays.
- **Atrax (LLM) protections:**
  - Separate, stricter per-player rate limits (e.g. one Atrax request per 3-5 s per player) and a global concurrency cap/queue.
  - A per-day token budget.
  - Moderation of player input before it goes to the model.
  - Output treated as untrusted text (escaped like player chat).
  - Prompt-injection hygiene: player text goes in clearly delimited user turns, tools exposed to the model are whitelisted, and world-state changes requested by the model are validated server-side like any client action.
- **Auth:**
  - Start with anonymous guest sessions: the server issues a signed token (JWT or opaque session ID in an HttpOnly cookie) on first visit, with a random cyberpunk handle.
  - Later add OAuth (Discord/Google/GitHub via a library like Auth.js/Lucia-style session handling, or a hosted provider like Clerk) to keep progress across devices.
  - Validate the token on the WebSocket upgrade or room join (Colyseus has an `onAuth` hook — general knowledge), and use WSS only.
- **Secrets:** `ANTHROPIC_API_KEY` lives only in the host's secret store (Fly secrets, Render/Railway env vars, Cloudflare Worker secrets) and is read by the Node server. It is never bundled into client JS or exposed through any endpoint. The browser talks only to your server, which proxies LLM calls.

### Gaps
- No 2026-specific sources were gathered on chat rate-limiting libraries or auth providers (Auth.js, Lucia's status, Clerk pricing). The recommendations above are standard practice and are not individually cited.
- Anthropic's own guidance on API key handling was not fetched in this research slice.

---

## 6. Hosting: running a persistent Node WebSocket server cheaply; keeping secrets server-side

### Takeaway
A persistent, stateful WebSocket game server wants a long-running process, not serverless functions. The cheapest sane options are:
- a small VPS or Fly.io machine (from about $2-5/month for tiny instances);
- Render's flat-priced instance (about $7/month starter, vendor-stated);
- Railway Hobby (from $5/month, usage-based).

Cloudflare Durable Objects with the WebSocket Hibernation API is attractive for room-per-object designs, but it is not Node: it runs on the Workers runtime and requires the paid plan.

### Cited Findings
- Fly.io bills Machines per second while running. A `shared-cpu-1x` with 256 MB is listed at $0.0030/h (about $2.19/month). A Fly.io "2026 Pricing Update" says CPU pricing is unchanged, RAM is $6.00/GB/month, and the update is effective October 1, 2026. A Fly changelog entry "Introducing the Free plan" is dated 2026-11-23, but third-party 2026 write-ups say Fly has no standing free tier, so current free-tier terms are unclear — [Fly.io pricing](https://fly.io/docs/about/pricing/); [Fly.io 2026 pricing update](https://fly.io/pricing-update/); [Fly changelog: Introducing the Free plan](https://fly.io/changelog/introducing-the-free-plan.md) (all via search snippet; fly.io was blocked for direct fetch); [Activepieces: Fly.io pricing 2026](https://www.activepieces.com/blog/fly-io-pricing-in-2026-for-machines-volumes-and-ips)
- Render vs Railway (vendor and secondary sources):
  - Render lists a Starter web service at $7/month for 0.5 vCPU/512 MB, versus about $15/month on Railway at full utilization. At 1 vCPU/2 GB it lists $25 versus $40. This is a Render-authored comparison, so treat it as a vendor claim.
  - Railway's own docs describe Render pricing as "from $7/mo for 0.5 CPU and 512 MB up to $450/mo, plus a $0-$499/mo workspace fee".
  - Render reportedly overhauled workspace pricing on 1 Aug 2026.
  - Railway Hobby is reported at $5/month, always-on on paid plans.
  Sources: [Render: Railway vs Vercel](https://render.com/articles/railway-vs-vercel); [Railway docs: compare to Render](https://docs.railway.com/platform/compare-to-render); [Encore: Render vs Railway (Nov 2026)](https://encore.dev/articles/render-vs-railway); [DEV: Railway vs Render 2026](https://dev.to/selfhost/railway-vs-render-pricing-reliability-the-2026-verdict-2fpp)
- Usage-based platforms lose their scale-to-zero advantage for WebSocket servers because heartbeats keep instances active, so you pay continuously — [Findstack: Railway vs Render vs Fly.io](https://findstack.com/resources/railway-vs-render-vs-fly-io)
- Cloudflare Durable Objects:
  - Available only on the Workers Paid plan, at $0.15 per million requests and $12.50 per million GB-s of duration.
  - The Hibernation WebSocket API lets idle objects be evicted while clients stay connected, and duration is not billed during hibernation. Using `accept()` instead bills duration for the whole connection.
  - Per-connection state must be saved via `serializeAttachment()`/`deserializeAttachment()` because the constructor re-runs on wake.
  Sources: [Cloudflare DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing); [Cloudflare DO WebSockets best practices](https://developers.cloudflare.com/durable-objects/best-practices/websockets)
- A third-party estimate puts a 1,000-socket, 20-room DO scenario at about $5 with hibernation vs about $83 without (secondary; may be dated) — [LeanOpsTech: DO pricing](https://leanopstech.com/blog/cloudflare-durable-objects-pricing/)
- AI Town documents self-hosting via Docker Compose (self-hosted Convex) and a Fly.io deployment path — [a16z-infra/ai-town](https://github.com/a16z-infra/ai-town)
- Hubs Community Edition self-hosting runs on Kubernetes and requires Kubernetes experience. This is a heavy hosting model for a small team — [Mozilla: future of Hubs](https://hubs.mozilla.com/labs/sunset); [UploadVR: Mozilla Hubs shutdown](https://uploadvr.com/mozilla-hubs-shutdown)

### Inferences
- **Recommendation for the Atrax world:**
  - **Phase 1:** one always-on Node process on a $5-12/month VPS (e.g. Hetzner, DigitalOcean) or a Fly.io `shared-cpu-1x` with 512 MB-1 GB RAM plus a volume (for SQLite) or managed Postgres. Put Caddy or Fly's proxy in front for TLS/WSS.
  - Serve the static client (Vite build) from a CDN (Cloudflare Pages, Netlify, or the same box).
  - **Disable auto-stop/scale-to-zero** for the game server, or the world "sleeps" and Atrax's sense of continuous time breaks. Alternatively, allow it to sleep and have the server compute elapsed in-world time on wake.
- **Phase 2:** move to managed Postgres plus Redis, run 2+ Node processes with room routing (Colyseus' Redis presence/driver), and add region pinning.
- Choose Cloudflare Durable Objects or PartyServer only if you're willing to write for the Workers runtime instead of Node. It's an excellent fit for "one DO per zone room" with built-in SQLite storage and near-zero idle cost via hibernation. But Node-specific libraries (Colyseus, uWS) won't run there, and LLM calls inside a DO count toward duration while awaiting (unless hibernation applies).
- **Secrets:** set `ANTHROPIC_API_KEY` with the platform's secret mechanism (`fly secrets set`, Render/Railway environment variables, `wrangler secret put`). Load it via `process.env`, never commit it, never send it to the client, and rotate it on any suspected leak. Also put a server-side spend cap or budget on LLM usage.

### Gaps
- PartyKit's 2026 status (it was acquired by Cloudflare in 2024 and evolved into "PartyServer"/agents tooling, per general knowledge) could not be verified. Searches returned no PartyKit results.
- Exact current Fly.io free-plan contents (changelog dated 2026-11-23) could not be read because fly.io was blocked.
- Render's post-August-2026 pricing table was not verified directly. Figures come from Render's and Railway's comparison pages and third-party articles.
- No VPS (Hetzner, DigitalOcean, OVH) pricing was fetched in this slice.

---

## 7. Open-source projects worth studying

### Takeaway
- **a16z AI Town:** the closest analogue for LLM agents living in a shared world. Study it for agent memory and loop design, not for 3D.
- **Hubs Community Edition:** a mature browser-3D social stack, but operationally heavy (Kubernetes).
- **Colyseus examples and the three.js WebGPU examples (bloom-emissive):** the practical building blocks.

### Cited Findings
- **a16z-infra/ai-town:**
  - MIT-licensed "deployable starter kit" inspired by the *Generative Agents* paper, with about 11k stars, 1.3k forks and 1,160 commits.
  - Stack: PixiJS rendering; Convex for backend, database, game engine and vector search; optional Clerk auth; Vercel hosting; default LLM llama3 via Ollama with `mxbai-embed-large` embeddings. It also supports OpenAI, Together.ai, and any OpenAI-compatible API.
  - Operations: the simulation pauses after 5 minutes of window inactivity, and a cron job manages idle worlds.
  - Self-hosting via Docker Compose or Fly.io.
  - Source: [GitHub: a16z-infra/ai-town](https://github.com/a16z-infra/ai-town)
- **Mozilla Hubs:**
  - Mozilla shut down hosted Hubs (demo server, subscriptions) on May 31, 2024, and stopped maintaining the code.
  - The codebase is now maintained by the Hubs Foundation, and the open-source "Community Edition" targets self-hosting on Kubernetes.
  - Sources: [Mozilla: future of Hubs](https://hubs.mozilla.com/labs/sunset); [mozilla/hubs GitHub](https://github.com/mozilla/hubs); [Ryan Schultz: Mozilla ceases support, Community Edition continues](https://ryanschultz.com/tag/mozilla-hubs/)
- **Hubs code history:** the Hubs codebase used bitECS (the bitECS repo is mirrored under the Mozilla org) — [github.com/mozilla/bitecs](https://github.com/mozilla/bitecs)
- **Official three.js example `webgpu_postprocessing_bloom_emissive`:** the starting point for neon selective bloom on the WebGPU renderer — [three.js forum thread linking the example](https://discourse.threejs.org/t/is-there-a-selective-bloom-pass-other-than-the-threejs-example/60155); [BloomNode docs](https://threejs.org/docs/pages/BloomNode.html)
- **geckos.io demos:** three.js and Babylon community threads show browser games over UDP via geckos.io — [three.js forum: geckos.io](https://discourse.threejs.org/t/html5-multiplayer-games-over-udp-client-server-using-geckos-io/15896); [Babylon forum: geckos.io](https://forum.babylonjs.com/t/html5-multiplayer-games-over-udp-client-server-using-geckos-io/11436)
- **Gaffer On Games "Networked Physics" series:** the canonical reading on deterministic lockstep vs snapshot interpolation vs state sync — [gafferongames.com/categories/networked-physics](https://gafferongames.com/categories/networked-physics/)

### Inferences
- **Study map:**
  - AI Town for agent memory, reflection and conversation orchestration, and for pausing simulation when nobody is watching.
  - Colyseus example projects/templates for the room lifecycle, `onAuth`, schema and reconnection.
  - three.js examples for TSL post-processing, instancing and `BatchedMesh`.
  - Hubs for avatar networking, the permission model and moderation tooling in a social 3D space.
  - Gaffer for netcode fundamentals.
- AI Town pauses its simulation when idle. For a project framed as "a study of the AI", consider the opposite: let Atrax keep a slow, cheap background loop (e.g. a reflection every N hours) so the agent has continuity even with no visitors, with spend caps in place.

### Gaps
- Colyseus' official examples list and three.js multiplayer demo repos could not be enumerated: colyseus.io was blocked and no specific "three.js multiplayer template 2026" repo was verified.
- Hubs Foundation 2026 activity (releases, roadmap) was not found. The latest sourced information is from the 2024 transition.
- Other relevant OSS (e.g. Third Room, Webaverse, Hyperfy) was not researched in this slice. Their 2026 status is unknown.

---

## 8. Synthesis: which overall stack should the Atrax world use?

### Takeaway
For a small team in December 2026, use:
- **Client:** TypeScript + Vite + three.js r18x `WebGPURenderer` (auto WebGL 2 fallback), with TSL shaders, `BloomNode` selective bloom on emissive neon, and instanced/batched procedural city blocks.
- **Server:** Node.js 22/24 + Colyseus 0.17. You get rooms per zone, schema delta sync, `StateView` interest management and auto-reconnect.
- **Persistence:** Postgres with pgvector, or SQLite with a vector extension on a single box, for accounts, world state, an event log and Atrax's memory.
- **Content:** Zod-validated JSON with a hot-reloading content registry, plus a plugin interface for new features.
- **Hosting:** a single always-on VPS or Fly.io machine with the Anthropic key held only server-side.

### Cited Findings
- Rendering engine and WebGPU status: see Section 1 ([three.js releases](https://github.com/mrdoob/three.js/releases); [gpuweb wiki](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status))
- Colyseus 0.17 features: see Section 2 ([Colyseus 0.17 blog](https://colyseus.io/blog/colyseus-017-is-here/))
- Single-process capacity: see Section 3 ([Colyseus FAQ](https://docs.colyseus.io/faq); [Cryptic Killer case study](https://colyseus.io/success-stories/unboxing-the-cryptic-killer/))
- Hosting costs: see Section 6 ([Fly.io pricing](https://fly.io/docs/about/pricing/); [Cloudflare DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing))

### Inferences
- **Alternatives and tradeoffs:**
  - **Babylon.js 9 instead of three.js:** more built-in features (clustered/volumetric lighting, frame graph, floating origin, inspector), at the cost of a heavier bundle and a smaller pool of community snippets.
  - **Raw `ws` or uWebSockets.js instead of Colyseus:** maximum control and performance, but you'd write rooms, reconnection, delta encoding and matchmaking yourself.
  - **Cloudflare Durable Objects instead of a VPS:** near-zero idle cost and global edge, but not Node, with a different programming model.
  - **WebGL-only (`WebGLRenderer`) instead of WebGPU:** maximum compatibility, but it works against where three.js development is heading.
- **Minimal "vertical slice" order:**
  1. three.js scene with one neon street (instanced buildings, emissive signs, bloom, fog, rain).
  2. Colyseus room with authoritative movement at 20 Hz, client prediction and remote interpolation.
  3. Chat with rate limiting and text-node rendering.
  4. Atrax as a server-side entity, with a behaviour loop (patrol/idle/approach) on the tick and LLM dialogue calls on a separate async queue. Memories go to Postgres and are retrieved per conversation.
  5. Persistence checkpoints and an event log.
  6. Content registry plus the first plugin (e.g. a "spell" system) to prove extensibility.
- Keep the AI knight's "mind" (LLM calls, memory store, reflection jobs) in its own server module or process with a narrow, validated interface to the world simulation (observe/act). You can then evolve it independently, swap models, and log every perception and action for the "study of consciousness" angle.

### Gaps
- Node.js LTS version status for Dec 2026 was not verified in this slice (Node 24 is expected to be Active LTS, per general knowledge).
- No end-to-end cost estimate for LLM usage per active player was produced here (depends on model choice and pricing, outside this slice).
