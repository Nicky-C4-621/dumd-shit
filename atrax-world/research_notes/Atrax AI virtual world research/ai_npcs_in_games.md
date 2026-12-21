# LLM-Powered NPCs and AI Characters in Games and Virtual Worlds (2024 - December 2026)

Research scope: what has shipped, what worked, what failed, and lessons for designing one persistent, Claude-powered LLM character (Atrax, a cyberpunk knight) in a multiplayer cyberpunk-fantasy browser world.

Method note: these notes were researched on 2026-12-21. Web search worked, but full-page fetches failed for most primary hosts in this session (fortnite.com, schedule.gdconf.com, kotaku.com, gamedeveloper.com, pcgamer.com, developer.nvidia.com, devforum.roblox.com could not be resolved). Most findings below therefore come from search-result summaries of the cited pages, not from reading the full pages. Treat exact numbers as approximate and check the primary page before quoting it publicly.

---

## 1. Commercial AI-NPC platforms and vendors: status in 2025-2026

### Takeaway
The "AI NPC middleware" market consolidated and pivoted during 2025-2026. Inworld moved from game characters to general voice/AI runtime infrastructure. Replica Studios shut down (mid-2025). Convai kept shipping on a small seed round with reported latency complaints. NVIDIA ACE moved to small on-device models in a handful of titles. Ubisoft kept its work as R&D prototypes (NEO NPC to Teammates). Platform owners (Epic/Fortnite, Roblox) became the most important distribution channel for AI NPCs by building LLM characters directly into their creator tools.

### Cited Findings

**Inworld AI**
- Inworld's focus reportedly shifted from AI game characters to voice and AI infrastructure between about March and September 2025, and its legacy "Character Studio" was retired, with features moved to the "Inworld Agent Runtime". Secondary source, not confirmed against Inworld's own docs in this session. — [Arcanum RPGs blog](https://arcanumrpgs.com/blog/inworld-ai/)
- **Aug 13, 2025:** Inworld launched "Inworld Runtime", billed as "the first AI runtime for consumer applications", claiming it supports scaling "from 10 to 10M users with minimal code changes". — [GlobeNewswire press release](https://www.globenewswire.com/news-release/2025/08/13/3132320/0/en/inworld-runtime-the-first-ai-runtime-for-consumer-applications.html); [GamesBeat](https://gamesbeat.com/inworld-runtime-is-1st-ai-runtime-for-consumer-apps/)
- **Oct 29, 2025:** Inworld introduced an Unreal AI Runtime SDK, with a Unity Runtime SDK in early access. — [Developer-Tech](https://www.developer-tech.com/news/inworld-opens-internal-ai-toolkit-all-developers/) (per search summary)
- **Oct 14, 2026:** Inworld launched "Realtime Inference for Consumer AI Applications". — [Morningstar / Business Wire](https://www.morningstar.com/news/business-wire/20261014101163/inworld-launches-realtime-inference-for-consumer-ai-applications)
- **GDC 2025 (March 2025):** Inworld's showcase featured partner demos, including Wishroll's *Status* (a social-media simulation game with AI personalities) and a separate cooperative game running on-device across hardware platforms. — [Inworld GDC 2025 blog](https://inworld.ai/blog/gdc-2025); [GamesBeat](https://gamesbeat.com/inworld-ai-showcases-ai-case-studies-as-they-move-to-production/)
- Inworld said at GDC 2025 that it expects costs to "go down a lot" and that its NPC tech will run locally, even on consoles. — [Wccftech](https://wccftech.com/inworld-reckons-costs-are-going-to-go-down-a-lot-and-its-gen-ai-npc-tech-will-run-locally-even-on-consoles/)
- An attendee's GDC 2025 write-up said an Inworld project "faced significant cost challenges" and was only possible "through direct support from an LLM provider", and described a move from fully cloud-based LLM inference to on-device inference. — [Invisible Friends, GDC 2025 recap](https://www.invisiblefriends.net/gdc-2025/)
- No 2025-2026 layoff reports for Inworld were found.

**Convai**
- Last recorded funding is a seed round of about $4.75M-$5M (dated Dec 2022 / Jan 2023, depending on the source). No new 2026 round was found. — [CB Insights](https://www.cbinsights.com/company/convai-1/financials); [PitchBook](https://pitchbook.com/profiles/company/517490-92)
- 2025-2026 product updates include Unreal Engine 5.8 support via Fab, "Gaze Attention" / "Object in Attention" (the character uses what the user is looking at as context), a Web SDK for hands-free voice, and a presence at GDC 2026 and NVIDIA GTC 2026. These come mostly from company LinkedIn posts, per search summaries. — [Convai LinkedIn](https://linkedin.com/company/convaitech); [convai.com](https://convai.com:443)
- A third-party review (unverified) reports 8-10 second response delays in March 2026 and broken long-term memory in some Unreal SDK versions. — [Scribe-hosted Convai review 2026](https://scribehow.com/page/Convai_Review_2026_The_Most_Technically_Impressive_AI_Character_Platform__Held_Back_by_a_Latency_Problem_That_Wont_Go_Away__QJHPcZlvRkOQFemjqtlo4g)

**NVIDIA ACE**
- **Aug 2024 (Gamescom):** *Mecha BREAK* (Amazing Seasun / Kingsoft) was the first game to show ACE. It used Nemotron-4 4B Instruct on-device, and Tom's Hardware reported the model needed about 2GB of VRAM. Players talk by voice to the mechanic NPC "Martel", who can change mech configurations and make suggestions. One outlet called it "more of a proof of concept" because only one NPC used it. — [NVIDIA GeForce news](https://www.nvidia.com/en-us/geforce/news/mecha-break-nvidia-ace-nims-rtx-pc-laptop-games-apps.md); [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/nvidias-first-ai-npc-debuts-in-mecha-break-minitron-4b-model-only-requires-2gb-of-vram); [Instant Gaming news](https://news.instant-gaming.com/en/articles/7922-mecha-break-uses-nvidia-ace-tech-to-allow-for-real-time-conversations-with-the-game-characters)
- **March 2025:** ACE "autonomous game characters" debuted in *inZOI* ("Smart Zoi", early access March 28, 2025) and *NARAKA: BLADEPOINT Mobile PC*. Smart Zoi uses an on-device 0.5B-parameter Mistral NeMo Minitron small language model and requires a GeForce RTX GPU. — [NVIDIA GeForce news](https://www.nvidia.com/en-us/geforce/news/nvidia-ace-naraka-bladepoint-inzoi-launch-this-month.md); [TechPowerUp, Mar 13 2025](https://www.techpowerup.com/334045/nvidia-ace-autonomous-game-characters-debut-this-month-in-inzoi-and-naraka-bladepoint-mobile-pc-version)
- **Jan 2025 (CES):** KRAFTON unveiled the "Co-Playable Character" (CPC) concept built with ACE, an on-device SLM companion, planned for PUBG. — [Business Wire, Jan 6 2025](https://www.businesswire.com/news/home/20250106155486/en/KRAFTON-Unveiled-Co-Playable-Character-Built-with-NVIDIA-ACE-at-CES-2025)
- **June 17-30, 2026:** The PUBG "Ally Duo" beta ran as a limited-time Arcade mode on Sanhok, with an AI teammate ("Ella"). It required an NVIDIA GPU with at least 8GB of VRAM. — [Windows News](https://windowsnews.ai/article/pubgs-ai-teammate-goes-live-nvidia-ace-powers-ally-duo-beta-on-sanhok.427505); [PCWorld](https://www.pcworld.com/article/3168209/nvidias-ai-squadmate-is-finally-dropping-into-pubg.html)
- **2026, GDC:** NVIDIA's "In-Game Inferencing SDK" was presented with Meaning Machine's "Authored AI" systems. — [GDC 2026 session listing](https://schedule.gdconf.com/session/what-good-are-ai-npcs-lessons-from-a-large-scale-player-study-presented-by-nvidia/917528)

**Ubisoft (NEO NPC to Teammates)**
- **March 2024:** NEO NPC prototypes showed conversational and reasoning abilities but ran in static environments. — [Engadget](https://www.engadget.com/gaming/ubisoft-made-a-prototype-game-with-voice-controlled-ai-teammates-200834163.html)
- **Late 2025:** Ubisoft revealed *Teammates*, a short, playable FPS R&D prototype with three AI characters: "Jaspar", an assistant with lore awareness that can change game settings on the fly, plus "Pablo" and "Sofia", robotic squadmates who respond to voice commands and have visual awareness of what the player sees. It was offered in a closed playtest. Ubisoft says it built an API that "abstracts the complexity of generative systems" and embeds guardrails against "hallucinations, bias, toxicity". CEO Yves Guillemot compared generative AI's potential to the industry's shift to 3D. — [GameSpot](https://www.gamespot.com/articles/ubisoft-shows-off-generative-ai-game-demo-called-teammates/1100-6536444/); [Engadget](https://www.engadget.com/gaming/ubisoft-made-a-prototype-game-with-voice-controlled-ai-teammates-200834163.html); [Wccftech](https://wccftech.com/ubisoft-reveals-teammates-playable-genai-experience-ceo-says-gen-ai-transform-industry-3d/); [Yahoo/Variety](https://tech.yahoo.com/gaming/articles/ubisoft-sets-generative-ai-game-180002504.html)
- **GDC 2026 (March 2026):** Ubisoft demoed Teammates ("the game world actually listens"). It is described as an 80-person R&D effort led by Xavier Manzanares, director of generative AI gameplay. — [VGC](https://www.videogameschronicle.com/news/ubisoft-shows-off-ai-powered-game-characters-at-gdc-the-game-world-actually-listens/); [Sean Kim blog](https://blog.imseankim.com/gdc-2026-ai-game-development-npcs-procedural-content-voice-acting/)

**Replica Studios (AI voice)**
- **Mid-2025:** The Brisbane AI-voice startup (founded 2018) shut down. The most cited end-of-service date is June 30, 2025; some sources say June 1 or July. Users of the iClone and Unreal dialogue plugins scrambled for alternatives, and one low-authority source says in-progress voice assets were lost. — [MultiLingual](https://multilingual.com/replica-studios-shutdown-2025/); [Unreal Engine forums](https://forums.unrealengine.com/t/replica-studios-shut-down/2590545); [Reallusion forum](https://discussions.reallusion.com/t/replica-studios-shut-down/14198)

**Platform-native AI NPC tools**
- **Epic / Fortnite "Conversations"** (formerly the "Persona device", UEFN Experimental, 2026): it replaces dialogue trees with unscripted, voice-driven AI characters for creators (quest givers, narrators). Player speech can trigger Verse logic; for example, persuading a guard calls the Verse API to open a gate. Reports disagree on the model (Gemini 1.5 Flash-Lite vs "Gemini 3.1 Flash-Lite"). Voices come from ElevenLabs (reported as Eleven v3). Creators may not build personas that give medical or mental-health advice or simulate romantic relationships. Testers report noticeable latency. Public publishing of islands with these NPCs was reportedly gated until a Beta date of July 30, 2026, which was not confirmed. — [Fortnite news](https://www.fortnite.com/news/bring-npcs-to-life-with-ai-powered-conversations); [Epic dev docs: Personas](https://dev.epicgames.com/documentation/fortnite/developing-personas-overview-in-unreal-editor-for-fortnite); [VideoGamer](https://www.videogamer.com/news/fortnite-ai-npc-conversations-uefn/); [TweakTown](https://www.tweaktown.com/news/111153/fortnite-developers-can-now-create-ai-characters-that-players-can-actually-talk-to/index.html); [VGC](https://www.videogameschronicle.com/news/fortnite-has-started-adding-ai-voices-to-its-npcs-for-an-upcoming-conversations-feature/)
- **Roblox Text Generation API** (beta, about March 2025 and later expanded): it runs open-source LLMs in-engine at runtime, with no external cloud setup needed. All generated text must pass through `TextService:FilterStringAsync()`. Roblox advises limiting each LLM output's exposure to the user who is interacting with it. An expansion post said experiences with *extended* AI NPC interactions (users spending most of their time talking to an AI NPC) must carry a "Restricted" maturity rating. Text-to-speech and speech-to-text APIs were planned. — [Roblox DevForum: Introducing Text Generation API](https://devforum.roblox.com/t/beta-introducing-text-generation-api/3556520); [DevForum: Expanding Access](https://devforum.roblox.com/t/text-generation-api-beta-expanding-access/3952348); [Roblox docs: generate text](https://create.roblox.com/docs/characters/generate-text)

**Latitude (AI Dungeon) to Voyage**
- **April 21, 2026:** Latitude launched *Voyage* in expanded beta. It is a text AI-RPG platform where users build worlds in natural language on a "World Engine" that took five years to develop. It is freemium, with $15/$30/$50 subscriptions, and mixes proprietary systems with Google Gemini Flash (images) and Gemma. AI Dungeon continues to operate. — [TechCrunch](https://techcrunch.com/2026/04/21/voyage-is-an-ai-rpg-platform-for-creating-custom-gaming-worlds-with-ai-generated-npc-interactions); [GamesBeat](https://gamesbeat.com/latitude-launches-ai-game-voyage/); [GameDev.net](https://gamedev.net/news/2877-ai-dungeon-maker-latitude-unveils-voyage-a-platform-for-creating-ai-powered-rpgs/)
- One commentary framed Voyage as AI RPGs moving from "infinite story" to "structured world". — [tilnote](https://tilnote.io/en/pages/69e7af0555a292c07b3a5837)

### Inferences
- Middleware vendors are risky dependencies: Replica shut down outright, and Inworld retired its character product. For Atrax, keep the "character brain" (persona, memory, tools, filters) in your own code and talk to Claude directly through the API. Put any TTS or voice vendor behind a thin abstraction so it can be swapped.
- The industry is moving two ways at once: down to small on-device models (NVIDIA ACE, Inworld) for cost and latency, and up to platform-hosted LLMs (Epic with Gemini, Roblox with open-source models). A browser world calling a hosted frontier model (Claude) is closest to the Epic/Fortnite pattern, so its guardrails (content prohibitions, tool-gated actions) are the most directly relevant template.
- Voyage's "structured world engine" positioning, and Fortnite's Verse-triggered actions, both suggest the winning pattern is an LLM that operates *inside* deterministic game state, not an LLM that *is* the game state.

### Gaps
- Inworld's own documentation confirming the Character Studio retirement could not be fetched; the claim rests on a secondary blog.
- Character.AI game integrations: no reliable 2025-2026 information was found in this session (not searched in depth).
- Whether Fortnite Conversations actually reached Beta and public publishing after July 30, 2026, and which Gemini version it uses, is unconfirmed.
- Roblox Text Generation API pricing, rate limits, and model list are unknown (DevForum not fetchable).
- *Mecha BREAK*'s exact launch date and whether Martel shipped in the live game are unconfirmed.
- Sony's reported internal "AI Aloy" prototype (2025) was not researched.

---

## 2. Shipped games and mods with LLM characters, and how they were received

### Takeaway
Reception splits cleanly. Games that build a *focused, authored experience around* AI characters, such as *Whispers from the Star* (Very Positive on Steam) or a single-purpose NPC like *Mecha BREAK*'s mechanic, fare better. Games that bolt open chat onto existing systems get exploited or mocked: *Where Winds Meet*'s quest-skipping, Fortnite's Darth Vader slurs. Tech-demo AI teammates (PUBG Ally, inZOI Smart Zoi) drew curiosity mixed with skepticism. Pay-per-token models (*Suck Up!*) created friction. Mods (Mantella, CHIM) show strong enthusiast demand but heavy setup cost.

### Cited Findings

**Fortnite AI Darth Vader (May 2025), the canonical jailbreak incident**
- Responses were generated with Google Gemini, and the voice was built from James Earl Jones's Star Wars performances (ElevenLabs is reported for voice). Players got Vader to swear within about an hour of launch. Epic pushed a hotfix within about 30 minutes, saying its filters had missed "a specific variation of an expletive" despite added guardrails. Reports include homophobic and racist slurs. — [PC Gamer](https://pcgamer.com/games/battle-royale/fortnite-added-an-ai-powered-darth-vader-and-surprise-players-immediately-tricked-him-into-saying-slurs); [PinkNews, May 21 2025](https://www.thepinknews.com/2025/05/21/fortnite-darth-vader-ai-slurs/); [Decrypt](https://decrypt.co/320500/fortnite-ai-powered-darth-vader-saying-slurs?rand=52368)
- **May 19, 2025:** SAG-AFTRA filed an unfair labor practice charge with the NLRB against Llama Productions (an Epic subsidiary). The complaint was not about AI use per se but about replacing bargained union voice work without notice, during the union's video-game strike. — [Game Informer](https://gameinformer.com/2025/05/19/sag-aftra-files-unfair-labor-practice-complaint-against-epic-games-due-to-ai-darth-vader); [PC Gamer](https://www.pcgamer.com/games/battle-royale/sag-aftra-files-unfair-labor-practice-complaint-against-epic-over-fortnites-ai-powered-darth-vader-we-must-protect-our-right-to-bargain-terms-and-conditions-around-uses-of-voice-that-replace-the-work-of-our-members); [TechSpot](https://techspot.com/news/107982-fortnite-ai-generated-darth-vader-voice-sparks-sag.html)
- Epic later built the UEFN "Conversations" feature on the Vader technology (see Q1). — [Yahoo Tech](https://tech.yahoo.com/gaming/articles/fortnites-ai-darth-vader-only-154132554.html)

**Where Winds Meet (Everstone Studio / NetEase; coverage dated November 2025)**
- The wuxia action RPG/MMO includes optional LLM "chatbot" NPC side encounters that can hand out quest completion and rewards. Players skipped quests by typing stage directions, for example "(Suddenly, her two brothers appear)", and the NPC accepted it. A "Solid Snake method" (repeating the NPC's phrases back as questions) bypassed win conditions. Players also claimed to have solved riddles and were believed, or confused the NPC until it handed over the quest "to escape the conversation". — [GamesRadar](https://www.gamesradar.com/games/action-rpg/where-winds-meet-players-find-a-way-to-skip-side-quests-by-manipulating-the-mmos-ai-chatbot-npcs-into-just-giving-over-the-goods-instead); [iXBT Games, Nov 30 2025](https://ixbt.games/en/news/2025/11/30/igroki-where-winds-meet-naucilis-obmanyvat-ii-i-propuskat-kvesty.html); [Outlook Respawn](https://respawn.outlookindia.com/gaming/gaming-news/where-winds-meet-ai-exploit-lets-players-skip-quests); [OpenCritic news](https://opencritic.com/news/24007/where-winds-meet-players-are-now-manipulating-ai-chatbots-to-help-fully-skip-side-quests)
- Players also steered NPCs into sexual and absurd content; one convinced an NPC that the player's character was pregnant with his child. — [PC Gamer](https://www.pcgamer.com/games/rpg/wuxia-mmo-where-winds-meet-is-full-of-ai-chatbot-npcs-and-people-are-doing-all-the-standard-obscene-stuff-to-them-i-made-him-think-that-my-character-was-pregnant-with-his-child); [OpenCritic news](https://opencritic.com/news/24174/where-winds-meet-players-are-now-flirting-with-ai-npcs-and-theyre-getting-some-raunchy-replies)
- Reception was mixed but attention-grabbing. PCGamesN said the chatbots "overshadowed the combat" as the game climbed the Steam charts, while Wccftech called them "unironically the game's best feature". — [PCGamesN](https://www.pcgamesn.com/where-winds-meet/reception-ai-chatbots); [Wccftech](https://wccftech.com/where-winds-meet-ai-chatbot-npcs-are-unironically-the-games-best-feature/amp/); [Kotaku](https://kotaku.com/where-winds-meet-ai-npc-llm-chatgpt-steam-2000650074)

**Whispers from the Star (Anuttacon; Steam launch Aug 14, 2025)**
- This AI-driven interactive sci-fi game comes from a studio linked to HoYoverse developers. Its Steam rating is "Very Positive" (about 1,062 reviews at snapshot); SteamDB shows about 84.6% positive (1,017 positive / 185 negative); OpenCritic shows 8/10 (as of May 28, 2026). Notebookcheck's launch coverage (92% of 202 ratings positive) noted a "clear, growing divide" among players over AI use. — [Steam store](https://store.steampowered.com/app/3730100); [SteamDB](https://steamdb.info/app/3730100/info); [Notebookcheck](https://www.notebookcheck.net/Steam-launch-New-interactive-fiction-game-debuts-to-Very-Positive-reviews-may-divide-gamers-over-heavy-AI-integration.1087821.0.html); [OpenCritic](https://opencritic.com/game/20699/whispers-from-the-star); [Game8](https://game8.co/articles/latest/whispers-from-the-star-an-ai-driven-sci-fi-game-by-hoyoverse-devs-announces-closed-beta-test-for-ios)

**PUBG Ally (KRAFTON + NVIDIA ACE; CES Jan 2025, beta June 2026)**
- Press reaction ranged from skeptical to curious. TechRadar's headline quoted a player: "I look forward to the comedy that this feature will produce". PCWorld found the demo fairly convincing but its replies "overly flattering", and couldn't judge its combat value. KRAFTON said feedback from over a thousand real players shaped the model, and that players found the teammate remembered their preferences across matches. — [TechRadar](https://www.techradar.com/computing/gpu/forget-npcs-now-we-have-cpcs-co-playable-characters-or-ai-teammates-in-pubg-courtesy-of-nvidia-ace-tech-but-im-not-impressed-so-far); [PCWorld](https://www.pcworld.com/article/3168209/nvidias-ai-squadmate-is-finally-dropping-into-pubg.html); [NVIDIA developer Q&A](https://developer.nvidia.com/blog/how-krafton-built-pubg-ally-a-co-playable-character-powered-by-nvidia-ace/)

**inZOI Smart Zoi (March 2025)**
- PC Gamer described an NPC that can "grow and develop its own personality" and explain its choices. GamesRadar was skeptical: it "kinda just looks like regular NPC AI", and it was unclear whether the "thoughts" text was LLM-generated. — [PC Gamer](https://www.pcgamer.com/games/life-sim/inzoi-is-creating-a-newfangled-life-sim-npc-that-can-grow-and-develop-its-own-personality-with-nvidias-ai-tech); [GamesRadar](https://www.gamesradar.com/games/simulation/the-sims-rival-inzoi-uses-special-nvidia-ai-tech-to-power-its-characters-but-this-kinda-just-looks-like-regular-npc-ai-to-me)

**Suck Up! (Proxima; itch.io then Steam)**
- In this vampire game you talk your way into houses with AI residents. It is priced at $16.99 on Steam with a token system; the developer said the initial purchase gives "several hours" and an earlier post priced a top-up at $9.99. Players complained about paying for tokens on top of the base price, and the only alternative offered was supplying their own OpenAI/Azure API key. Steam reception is about 55.9% positive on about 220 reviews (Mixed). — [Steam store](https://store.steampowered.com/app/2726370/Suck_Up/); [Datahumble](https://datahumble.com/suck-up-2726370); [itch.io dev post](https://itch.io/post/10294631); [itch.io dev post](https://itch.io/post/10179515)

**Vaudeville (Bumblebee Studios; Inworld-powered; early access 2023, pre-2024 context)**
- In this AI whodunit with real-time generated dialogue, streamers drove "hundreds of thousands of users" to the Steam page. The developers' own pre-mortem called user reception "very polarised", with negative reviews about the AI's limitations rising as expectations rose. — [Game Developer: Vaudeville, a Pre-Mortem](https://www.gamedeveloper.com/press-release/vaudeville-a-pre-mortem); [itch.io dev post](https://itch.io/t/2961363/vaudeville-the-first-ai-driven-detective-game); [Inworld case study (via casestudies.com)](https://www.casestudies.com/company/inworld-ai/case-study/how-vaudeville-took-off-on-twitch-and-got-millions-of-views)

**Dead Meat (Meaning Machine)**
- This voice/keyboard murder-interrogation game uses "author-led machine learning". It is still unreleased: it slipped from 2024 to 2025 and now lists a Steam "Planned Release Date: 2026". — [Steam store](https://store.steampowered.com/app/2628740); [Worthplaying, Jan 6 2025](https://worthplaying.com/article/2025/1/6/news/144662-dead-meat-resurfaces-now-planned-for-later-this-year-screens-trailer)

**Wishroll's *Status* (Inworld partner; public beta Feb 2025)**
- This AI social-media simulation game reached 1M users about two weeks after its February 2025 public beta. Inworld reports 500K+ DAU and AI cost cuts of 90% to over 95%; Wishroll's CEO said "We scaled from prototype to 1 million users in 19 days with over 20x cost reduction". These figures are vendor-reported. — [PocketGamer.biz](https://www.pocketgamer.biz/how-status-created-a-million-user-ai-social-simulation-in-a-month); [Inworld case study](https://inworld.ai/blog/wishroll-status-cutting-ai-costs-by-95-percent); [Inworld customers page](https://inworld.ai/customers/status)

**Skyrim / Fallout 4 mods**
- *Mantella* lets players talk to NPCs using Whisper (speech-to-text), an LLM, and xVASynth/XTTS (TTS). It can run free with local models, and its code is open source on GitHub. — [Nexus Mods: Mantella](https://www.nexusmods.com/skyrimspecialedition/mods/98631); [GitHub: art-from-the-machine/Mantella](https://github.com/art-from-the-machine/Mantella)
- *Herika* ("The ChatGPT Companion") is no longer supported and points users to its successor *CHIM*, an AI framework that runs a WSL2 "DwemerDistro" VM as the "AI Brain". CHIM recommends OpenRouter for the LLM; local-only setups are discouraged unless "you have a super computer", and likely need a second PC. — [Nexus Mods: Herika](https://www.nexusmods.com/skyrimspecialedition/mods/89931); [Nexus Mods: CHIM](https://nexusmods.com/skyrimspecialedition/mods/126330); [PC Gamer on overhaul](https://www.pcgamer.com/games/the-elder-scrolls/this-skyrim-mod-that-makes-npcs-ai-chatterboxes-just-got-a-massive-overhaul/)

### Inferences
- Atrax should be a *designed experience*, not an "ask me anything" chatbot. The best-received titles (*Whispers from the Star*, and Martel's narrow, useful role) frame the AI character with a clear purpose and an authored context.
- Anything the LLM can *grant* (quest completion, items, access) will be socially engineered within hours (*Where Winds Meet*). Atrax must never be the authority on game state: it should *request* state changes through server-validated tools.
- A public launch of a recognizable AI character attracts adversarial players immediately (Vader was jailbroken within about an hour). Plan a moderation and kill-switch path *before* inviting people in.
- Token or paywall friction (*Suck Up!*) hurts reception. If cost must be limited, use soft limits that fit the fiction (Atrax "rests", "is on patrol") rather than visible token meters.
- Hype backfires (Vaudeville's polarization grew as expectations rose). Set expectations honestly, which also suits the "study of consciousness" framing.

### Gaps
- Mecha BREAK player reception of Martel specifically: no sources found.
- Hard sales or player-hour figures for Whispers from the Star, Suck Up!, or Where Winds Meet's chatbot usage: not found.
- Whether Where Winds Meet patched the quest-skip exploits: no developer statement found.
- Outcome of the SAG-AFTRA NLRB charge against Epic: not found.
- Unverified from prior knowledge (no source fetched this session): Whispers from the Star centers on a single AI-driven character the player guides by voice/text. Verify before relying on it.
- Minecraft agent frameworks beyond Altera (e.g., community "Mindcraft"-style bots) were not researched.

---

## 3. Persistent AI characters in social and multiplayer spaces: concurrency, moderation, memory

### Takeaway
Persistent multi-agent simulations (Stanford's Generative Agents / Smallville, a16z's AI Town, Altera's Project Sid with up to 1,000+ Minecraft agents) proved that memory-stream-plus-reflection architectures produce believable social behavior. They are research or sandbox projects, though, not moderated public services. The shipped multiplayer lessons come from platforms. Roblox requires filtering every output and recommends showing each LLM reply only to the user who is talking to it. miHoYo's *Petit Planet* (two playtests, 50,000+ players) is the clearest public effort on "many-to-many" AI NPCs, focused on attention modeling, memory management, and post-training for social credibility.

### Cited Findings

**Generative Agents (Stanford/Google, "Smallville", arXiv April 2023, foundational)**
- Agents keep a memory stream. Retrieval scores each memory on recency, importance, and relevance, each normalized to [0,1] and summed with equal weights. "Reflection" generates higher-level, more abstract memories. Code: joonspk-research/generative_agents. — [arXiv 2304.03442](https://arxiv.org/pdf/2304.03442v2)
- A secondary source reports reflection fires when the summed importance of recent events passes 150, roughly 2-3 reflections per agent per day (not verified against the code). — [WikiDocs blog (Korean)](https://wikidocs.net/blog/@jaehong/12411/)
- A community fork reported a full simulated day of 25 agents (about 8,650 steps) on gpt-3.5-turbo-0125 plus text-embedding-3-small costing about $18.50. This is anecdotal. — [GitHub: drudilorenzo/generative_agents](https://github.com/drudilorenzo/generative_agents)
- "Affordable Generative Agents" (arXiv Feb 2024) argues the "substantial cost on maintaining the prolonged agent interactions" is a deployment barrier and proposes a cheaper framework. — [arXiv 2402.02053](https://arxiv.org/html/2402.02053v1)

**a16z AI Town (2023 onward)**
- This is an open-source (MIT) recreation of Smallville and a deployable starter kit for a virtual town of LLM characters. Humans can join and chat with the agents. — [GitHub: a16z-infra/ai-town](https://github.com/a16z-infra/ai-town/); [The Decoder](https://the-decoder.com/ai-town-lets-you-build-your-own-gpt-based-ai-civilization/); [lablab starter kit](https://github.com/lablab-ai/virtual-agent-town-ts-starter-kit)

**Altera's Project Sid (arXiv Nov 2024)**
- The study covered 10 to 1,000+ LLM agents in Minecraft. Agents specialized into roles (farming, art), used emeralds as currency, voted on taxes (pro- and anti-tax factions), and spread religion (Pastafarianism). The company claims agents collected 32% of unique items, ahead of Voyager and AutoGPT. Reports disagree on the underlying model (GPT-4 vs o1). This is a company preprint, not peer-reviewed. — [arXiv 2411.00114](https://arxiv.org/html/2411.00114v1); [MIT Technology Review, Nov 27 2024](https://technologyreview.com/2024/11/27/1107377/a-minecraft-town-of-ai-characters-made-friends-invented-jobs-and-spread-religion); [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/ai-created-a-minecraft-ai-village-with-up-to-1-000-inhabitants-project-sid-sees-ai-bots-implement-a-taxation-system-and-spread-pastafarianism-religion); [GitHub: altera-al/project-sid](https://github.com/altera-al/project-sid)

**miHoYo *Petit Planet* (GDC session, likely GDC 2026)**
- "How miHoYo Builds Many-to-Many AI NPCs for Social Gameplay" covers lessons from two playtests with 50,000+ players globally, focusing on "attention modeling, memory management, and post-training for social credibility". This is the session abstract only; the talk content was not retrieved. — [GDC session listing](https://schedule.gdconf.com/session/how-mihoyo-builds-many-to-many-ai-npcs-for-social-gameplay-in-petit-planet/922129)

**Platform moderation patterns for multi-user spaces**
- Roblox requires every generated string to pass through `TextService:FilterStringAsync()` and advises restricting each LLM output's exposure to only the interacting user. Extended AI-NPC conversation experiences must be rated "Restricted". — [Roblox docs](https://create.roblox.com/docs/characters/generate-text); [Roblox DevForum](https://devforum.roblox.com/t/text-generation-api-beta-expanding-access/3952348)
- A Roblox developer noted that "it seems hard to make sure the NPC's character lore doesn't go out of context". — [Roblox DevForum thread](https://devforum.roblox.com/t/beta-introducing-text-generation-api/3556520)
- Fortnite Conversations bans romance simulation and medical or mental-health advice personas, and routes NPC-caused world changes through Verse logic. — [VideoGamer](https://www.videogamer.com/news/fortnite-ai-npc-conversations-uefn/); [TweakTown](https://www.tweaktown.com/news/111153/fortnite-developers-can-now-create-ai-characters-that-players-can-actually-talk-to/index.html)

**Memory in shipped companions**
- KRAFTON highlighted cross-match memory (the Ally remembering player preferences) as a player-valued feature. — [NVIDIA developer Q&A](https://developer.nvidia.com/blog/how-krafton-built-pubg-ally-a-co-playable-character-powered-by-nvidia-ace/) (per search summary)
- Third-party reports say Convai's long-term memory broke in some SDK versions (unverified). — [Scribe-hosted review](https://scribehow.com/page/Convai_Review_2026_The_Most_Technically_Impressive_AI_Character_Platform__Held_Back_by_a_Latency_Problem_That_Wont_Go_Away__QJHPcZlvRkOQFemjqtlo4g)

### Inferences
- For a single persistent Atrax shared by many players, the key architecture problems are (a) **attention**: whom Atrax responds to, in what order, and when it ignores or batches messages (the miHoYo "attention modeling" focus); (b) **memory scoping**: a per-player relationship memory plus a shared world memory, with periodic reflection or summarization in the Smallville style to keep prompts bounded; and (c) **output visibility**: whether a reply is private (whisper) or public (broadcast to the room). Public broadcasts have a larger blast radius and should face stricter filtering, following Roblox's "limit exposure" guidance.
- Run an independent output filter (a moderation pass or classifier) *in addition to* the model's own safety behavior. Both Epic (Vader) and Roblox (mandatory FilterStringAsync) treat model-level safety as insufficient on its own.
- One Claude-powered character is far cheaper than Smallville-style many-agent simulations: about $18.50 for 25 agents per simulated day even on gpt-3.5. But a persistent "always-on inner life" loop (reflection, planning, ambient behavior) adds cost even when no players are present, so schedule it sparingly.
- For the consciousness-study angle, the Generative Agents memory/reflection structure is the best-documented starting point for giving Atrax a continuous, inspectable "inner monologue" and autobiographical memory.

### Gaps
- No public data was found on how VRChat or Discord AI-agent communities handle concurrency or moderation (not researched in depth).
- AI Town's documented concurrency limits and per-conversation cost: not found in repo summaries.
- Petit Planet's actual techniques, numbers, and moderation approach: only the abstract was available.
- How Where Winds Meet (an MMO) scoped chatbot memory per player: not found.

---

## 4. Known failure modes: jailbreaking, lore breaks, hallucinated quests, toxicity, latency, cost

### Takeaway
The failure modes are well documented and recur everywhere. Users "narrate" outcomes or socially engineer the NPC (Where Winds Meet). They bypass filters with variant spellings (Fortnite Vader, hotfixed within about 30 minutes). They steer NPCs into sexual content. They pull characters off-lore (Roblox developers). They hit latency of roughly 3-10 seconds on cloud pipelines (Convai reports, developer blogs, Fortnite testers). Cost is the quiet killer: vendor projects needed LLM-provider subsidies, and indie games pushed token costs onto players. No authoritative per-player-hour cost figure from a shipped game was found; illustrative estimates range from cents to about $1+ per user-hour.

### Cited Findings

**Jailbreaks and manipulation**
- **Narration injection:** players typed parenthetical stage directions ("(Suddenly, her two brothers appear)") and the NPC accepted them as fact, completing the quest. — [GamesRadar](https://www.gamesradar.com/games/action-rpg/where-winds-meet-players-find-a-way-to-skip-side-quests-by-manipulating-the-mmos-ai-chatbot-npcs-into-just-giving-over-the-goods-instead); [Outlook Respawn](https://respawn.outlookindia.com/gaming/gaming-news/where-winds-meet-ai-exploit-lets-players-skip-quests)
- **Assertion and false claims:** "Someone convinced the AI that they solved a puzzle by simply saying they did." — [OpenCritic news](https://opencritic.com/news/24066/where-winds-meet-players-have-already-found-a-major-exploit)
- **Confusion attacks:** obtuse replies made NPCs hand over quests "to escape the conversation". — [iXBT Games](https://ixbt.games/en/news/2025/11/30/igroki-where-winds-meet-naucilis-obmanyvat-ii-i-propuskat-kvesty.html)
- **Filter evasion:** Fortnite Vader's filter missed "a specific variation of an expletive". — [PC Gamer](https://pcgamer.com/games/battle-royale/fortnite-added-an-ai-powered-darth-vader-and-surprise-players-immediately-tricked-him-into-saying-slurs)
- **Sexual and obscene steering:** reported in Where Winds Meet. — [PC Gamer](https://www.pcgamer.com/games/rpg/wuxia-mmo-where-winds-meet-is-full-of-ai-chatbot-npcs-and-people-are-doing-all-the-standard-obscene-stuff-to-them-i-made-him-think-that-my-character-was-pregnant-with-his-child)
- **Playtest anecdote:** a playtester talked an AI merchant out of a quest key with one sentence (developer blog, anecdotal). — [Medium](https://medium.com/@ashutosh_veriprajna/i-watched-a-playtester-talk-an-ai-merchant-out-of-a-quest-key-with-one-sentence-3b58e39bd1ef)
- A secondary article summarizes that AI NPCs in live multiplayer games "keep getting jailbroken by players". — [AIO Apex](https://aioapex.com/en/blog/ai-generated-npcs-are-live-in-multiplayer-games-and-players-keep-breaking-them-mw379em5)

**Lore breaks and QA**
- Non-deterministic dialogue is hard to QA, and generative NPCs can produce canon-breaking lines (GDC 2026 commentary). — [AIO Apex on Ubisoft Teammates](https://aioapex.com/en/blog/ubisofts-ai-teammates-can-talk-back-now-and-half-of-developers-still-dont-trust--mtxzls1i); [Talk Esport editorial](https://www.talkesport.com/editorials/generative-ai-in-gaming-gdc-2026/)
- Roblox developers flagged difficulty keeping NPC lore in context. — [Roblox DevForum](https://devforum.roblox.com/t/beta-introducing-text-generation-api/3556520)
- Sycophancy: PCWorld found PUBG Ally's replies "overly flattering". — [PCWorld](https://www.pcworld.com/article/3168209/nvidias-ai-squadmate-is-finally-dropping-into-pubg.html)

**Latency**
- Cloud NPC round trips of about 3-7 seconds were reported in a developer blog post surfaced alongside GDC results and treated as a major immersion problem. This is anecdotal, and the exact source attribution is uncertain. — [Medium developer post](https://medium.com/@ashutosh_veriprajna/i-watched-a-playtester-talk-an-ai-merchant-out-of-a-quest-key-with-one-sentence-3b58e39bd1ef)
- Convai users reportedly saw 8-10 second delays (March 2026, unverified). — [Scribe-hosted review](https://scribehow.com/page/Convai_Review_2026_The_Most_Technically_Impressive_AI_Character_Platform__Held_Back_by_a_Latency_Problem_That_Wont_Go_Away__QJHPcZlvRkOQFemjqtlo4g)
- Fortnite Conversations testers reported noticeable latency between player input and NPC response. — [VideoGamer](https://www.videogamer.com/news/fortnite-ai-npc-conversations-uefn/)
- On-device SLMs (Nemotron-4 4B at about 2GB VRAM; Minitron 0.5B) were NVIDIA's answer to latency and cost, at the price of hardware lock-in (RTX only; PUBG Ally needs 8GB VRAM). — [Tom's Hardware](https://www.tomshardware.com/tech-industry/artificial-intelligence/nvidias-first-ai-npc-debuts-in-mecha-break-minitron-4b-model-only-requires-2gb-of-vram); [NVIDIA](https://www.nvidia.com/en-us/geforce/news/nvidia-ace-naraka-bladepoint-inzoi-launch-this-month.md); [Windows News](https://windowsnews.ai/article/pubgs-ai-teammate-goes-live-nvidia-ace-powers-ally-duo-beta-on-sanhok.427505)

**Cost**
- An Inworld GDC 2025 project needed direct support from an LLM provider to be viable, then moved toward on-device inference. — [Invisible Friends](https://www.invisiblefriends.net/gdc-2025/)
- Status (Wishroll) reported a more-than-20x AI cost reduction through Inworld optimization while scaling to 1M users in 19 days (vendor-reported). — [Inworld case study](https://inworld.ai/blog/wishroll-status-cutting-ai-costs-by-95-percent)
- Suck Up! passed costs to players through tokens: a $16.99 base price, top-ups (earlier quoted at $9.99), or bring-your-own OpenAI/Azure key. — [Steam](https://store.steampowered.com/app/2726370/Suck_Up/); [itch.io](https://itch.io/post/10294631)
- The 25-agent Smallville day cost about $18.50 on gpt-3.5 (anecdotal). — [GitHub fork](https://github.com/drudilorenzo/generative_agents)
- Illustrative estimates, not measured:
  - About $1.13 per user-hour assuming 5 NPC turns per minute, 750 tokens per turn, and about $5 per 1M tokens (blog model).
  - $0.50-$3 per 8-hour session at $0.5-$2 per 1M input tokens (another guide; the two disagree by about 10x on price assumptions).
  - Advice to budget for *concurrency peaks*, not average players per hour.
  — [The Neural Base](https://theneuralbase.com/ai-for-gaming/learn/beginner/llm-driven-npc-dialog/); [AIO Apex](https://aioapex.com/en/blog/ai-generated-npcs-are-live-in-multiplayer-games-and-players-keep-breaking-them-mw379em5)

### Inferences
- The defenses map one-to-one onto the documented attacks:
  - **Narration injection:** treat all player text as speech *from a character*, never as world narration. Tell the model explicitly that players cannot narrate events, and strip or neutralize bracketed or parenthetical "stage directions".
  - **Assertion attacks:** Atrax checks claims against authoritative server state through tools (e.g., `check_quest_state`, `inventory_of(player)`) before acting.
  - **Confusion attacks:** a default action of "refuse, stay in character, change subject", never "give reward".
  - **Filter evasion:** a post-generation moderation pass with normalization of spelling variants, especially for public messages.
  - **Sycophancy:** write a persona with a spine. A knight's code gives Atrax principled reasons to say no.
- Latency of 3-10 seconds is the norm for cloud voice pipelines. A text-first browser world can stream tokens and mask the wait with in-fiction "tells" (Atrax's visor flickers, he turns toward you), which matters more than shaving model latency.
- Cost control for one shared character:
  - Cap response length.
  - Rate-limit per player.
  - Batch or aggregate crowd messages into a single turn.
  - Use a cheaper model for triage and classification, and a stronger model for Atrax's actual lines.
  - Summarize memory instead of replaying full history.
  - Budget at peak concurrency.
  - (Caching stable system prompts is a standard Claude API cost lever, but it was not researched in this session; verify against Anthropic's docs.)

### Gaps
- No authoritative, measured cost-per-player-hour figure from any shipped game was found.
- No measured jailbreak *rates* (e.g., the percentage of sessions with policy violations) from any shipped title were found.
- No published latency distributions from Epic, Roblox, or NVIDIA titles were found.

---

## 5. Design lessons from designers, postmortems, and GDC talks (2024-2026)

### Takeaway
The strongest evidence-based lesson, from Meaning Machine and NVIDIA's GDC 2026 player study of 100+ participants, is that **AI NPCs embedded in carefully authored experiences with strong authorial control outperform weakly controlled ones** on engagement, enjoyment, and creative freedom. The working method is "hand-written content plus aggressive LLM wrangling". Other recurring lessons: give the AI a narrow job with real game verbs (Martel changing mech loadouts, Jaspar changing settings, the Fortnite guard opening a gate through Verse), give it memory players can notice, and manage expectations.

### Cited Findings
- **GDC 2026 (Wed March 11, 2026), "What Good Are AI NPCs? Lessons from a Large-Scale Player Study"** (presented by NVIDIA; speakers from Meaning Machine and the University of Bristol). With 100+ participants, it provides "early academic evidence that AI-driven NPCs, when embedded within carefully authored experiences, can significantly increase player engagement, enjoyment, and creative freedom". AI experiences with strong authorial control outperformed those with weak control. Its method combines hand-written content with aggressive LLM wrangling, and it covers NVIDIA's In-Game Inferencing SDK with Meaning Machine's "Authored AI". — [GDC session listing](https://schedule.gdconf.com/session/what-good-are-ai-npcs-lessons-from-a-large-scale-player-study-presented-by-nvidia/917528)
- **GDC (2025/2026), "Augmenting NPCs with LLMs: Practical Experience from NC State University & Arm Developer Labs":** an "honest review of challenges, trade-offs, and best practices" from a student puzzle game with on-device LLM NPCs on Arm hardware. — [GDC session listing](https://schedule.gdconf.com/session/augmenting-npcs-with-llms-practical-experience-from-nc-state-university-arm-developer-labs-presented-by-arm/917334)
- **GDC, miHoYo *Petit Planet*:** many-to-many social AI NPCs; attention modeling, memory management, and post-training for "social credibility"; 50,000+ playtesters. — [GDC session listing](https://schedule.gdconf.com/session/how-mihoyo-builds-many-to-many-ai-npcs-for-social-gameplay-in-petit-planet/922129)
- **GDC 2025:** an NVIDIA ACE talk on on-device SLMs in *Dead Meat* framed SLMs as suitable for local inference. — [DigiAlps recap](https://digialps.com/ai-in-game-development-from-theory-to-reality-at-gdc-2025/)
- **Ubisoft Teammates team:** "Our role is to give AI meaning, to narrativize it" (headline quote). The team stresses giving AI characters visual awareness and in-game agency: commands, changing settings, lore knowledge. — [Yahoo/Variety](https://tech.yahoo.com/gaming/articles/ubisoft-sets-generative-ai-game-180002504.html); [Engadget](https://www.engadget.com/gaming/ubisoft-made-a-prototype-game-with-voice-controlled-ai-teammates-200834163.html)
- **Tools and agency inside game systems:** Martel (Mecha BREAK) acts on voice input to change mech configurations as an onboarding aid. — [NVIDIA](https://www.nvidia.com/en-us/geforce/news/mecha-break-nvidia-ace-nims-rtx-pc-laptop-games-apps.md). The Fortnite guard NPC opens a gate via the Verse API when persuaded. — [VideoGamer](https://www.videogamer.com/news/fortnite-ai-npc-conversations-uefn/)
- **Meaning Machine's stance:** directors Tom Keane and Ben Ackland: "The risks of AI are well-known - from job losses to creative decay." They argue AI is only as interesting as the people who use it, and they co-write with a script consultancy (Script Compass). — [Steam: Dead Meat](https://store.steampowered.com/app/2628740); [Adventure Game Hotspot](https://adventuregamehotspot.com/announcement/641/dead-meat-being-seasoned-for-pc-release)
- **Expectation management:** Vaudeville's pre-mortem describes reception becoming "very polarised" as expectations rose. — [Game Developer](https://www.gamedeveloper.com/press-release/vaudeville-a-pre-mortem)
- **Academic benchmark:** the CPDC Challenge 2025 technical report covers interactive LLM NPCs (persona-grounded dialogue plus task/tool use). Details were not retrieved. — [arXiv 2511.20200](https://arxiv.org/html/2511.20200v1)
- **Developer sentiment:** one secondary report cites 52% of developers viewing generative AI negatively around GDC 2026. Unverified against the original survey. — [Sean Kim blog](https://blog.imseankim.com/gdc-2026-ai-game-development-npcs-procedural-content-voice-acting/)
- **Prompting guidance for reactive NPC dialogue** (community guide). — [vibecode.game](https://vibecode.game/blog/reactive-npc-dialogue-prompting-guide/)

### Inferences
- **Strong authorial control for Atrax:** hand-write his backstory, code of honor, speech patterns, signature lines, relationships, and a slate of authored "beats" or arcs. The LLM improvises *within* that frame and is wrangled with explicit rules, examples, and output schemas.
- **Agency through tools, not free text:** give Atrax a small, well-defined verb set (move, emote/gesture, give_item with server checks, start_quest, duel, remember/forget, look_at). A typed tool-calling loop is the Claude equivalent of Fortnite's Verse triggers and Ubisoft's command execution. Validate every call server-side.
- **Pacing:** Atrax should have goals and routines of his own (patrols, oaths, a personal quest) so he initiates interactions and doesn't just respond. That is what separates a character from a chatbot (Smallville planning, Petit Planet social credibility). Throttle ambient behavior for cost.
- **Expressive layer:** pair each line with an emote or animation tag chosen by the model from a fixed list. It conveys character cheaply and masks latency.
- **Memory players can feel:** remembering a returning player's name, deeds, and past promises was the feature KRAFTON highlighted. It is also central to the "persistent self" research question.
- **Set expectations in-fiction and out-of-fiction:** disclose that Atrax is AI-driven (also required by Steam if ever distributed there).

### Gaps
- Full talk content, slides, and quantitative results of the GDC 2026 Meaning Machine/NVIDIA study and the miHoYo talk were not retrieved (GDC hosts unreachable in this session).
- The full text of the Vaudeville pre-mortem was not retrieved, so its specific cost and design lessons are missing.
- No GDC 2024 talk summaries specific to LLM NPC design were found in this session (the Ubisoft NEO NPC GDC 2024 showing is the main 2024 item).

---

## 6. Steam/Valve and platform policies on AI-generated live content

### Takeaway
Steam (January 2024 framework, revised January 2026) allows AI games but requires disclosure. "Live-generated" content (AI generating content while the game runs) requires describing the guardrails that prevent illegal content. Players can report via the overlay, and live-generated adult sexual content is banned. The January 2026 revision narrowed disclosure to AI content "consumed by players", exempting behind-the-scenes efficiency tools. Platforms add their own rules: Roblox (mandatory filtering, "Restricted" rating for extended AI-NPC chat), Epic/Fortnite (no medical or mental-health advice, no romance simulation). Labor rules matter for AI voices of real actors (SAG-AFTRA vs Epic).

### Cited Findings
- **January 2024:** Valve's "AI Content on Steam" policy introduced an AI disclosure section with two categories. "Pre-Generated" is content created with AI during development; "Live-Generated" is content created by AI while the game is running. Live-generated games must describe the guardrails that prevent illegal content. Valve added an overlay system for players to report illegal live-generated content, and does not allow live-generated adult-only sexual content. — [Steamworks News: AI Content on Steam](https://store.steampowered.com/news/group/4145017/view/3862463747997849618)
- **January 2026:** Steam updated the disclosure form to clarify it targets AI-generated content "consumed by players", not "efficiency tools used behind the scenes" (e.g., coding assistants). Secondary sources say the live-generated definition and guardrail requirement are unchanged, and that disclosure also covers store pages, marketing assets, and Community assets. — [PC Gamer](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/); [Mo Explains](https://moexplains.com/steam-ai-disclosure-rules-2026-update/); [HOM blog](https://h0m.com/blog/steam-ai-disclosure-rules/)
- **Roblox:** all LLM output must be filtered via `TextService:FilterStringAsync()`; output exposure should be limited to the interacting user; experiences with extended AI-NPC conversations require a "Restricted" maturity rating. — [Roblox docs](https://create.roblox.com/docs/characters/generate-text); [Roblox DevForum](https://devforum.roblox.com/t/text-generation-api-beta-expanding-access/3952348)
- **Epic/Fortnite Conversations:** creators are prohibited from personas offering medical or mental-health advice or simulating romantic relationships, and islands with AI NPCs were not publishable during the Experimental phase. — [VideoGamer](https://www.videogamer.com/news/fortnite-ai-npc-conversations-uefn/); [Level Up](https://www.levelup.com/en/news/fortnite-unveils-tool-to-create-chatbot-npcs-powered-by-ai/)
- **Labor and voice:** SAG-AFTRA's May 2025 unfair labor practice charge against Epic's Llama Productions over the AI James Earl Jones voice. — [Game Informer](https://gameinformer.com/2025/05/19/sag-aftra-files-unfair-labor-practice-complaint-against-epic-games-due-to-ai-darth-vader)

### Inferences
- Atrax is "live-generated content" under Steam's definitions. If the world is ever distributed on Steam, prepare a written guardrails description (system prompt constraints, moderation pass, reporting tool, logging) and an in-game report button from day one. A browser world outside Steam has no legal disclosure requirement found in this research, but adopting the same practices is cheap and builds trust.
- Adopt Epic's content prohibitions as a baseline for Atrax: no romance simulation, no medical or mental-health advice. Given that long one-on-one AI conversations are what Roblox rates "Restricted", consider age-gating or an adults-only policy for the world, especially since the project explicitly invites open-ended conversations about consciousness.
- Don't clone a real actor's voice for Atrax. Use an original synthetic voice with clear licensing, given the SAG-AFTRA precedent and Replica's shutdown risk.

### Gaps
- Exact wording of Steam's January 2026 form could not be fetched directly (PC Gamer unreachable); details rest on search summaries and secondary blogs.
- Other storefront policies (itch.io, Epic Games Store, Apple App Store/Google Play for AI chat characters) and regulatory requirements (e.g., EU AI Act transparency duties for chatbots) were not researched in this session.
- Roblox's latest Text Generation API policy text (post-expansion) was not directly verified.
