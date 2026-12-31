---
name: game-playtest
description: "Design and playtest original game mechanics, controls, progression and game feel. Use for playable prototypes, balancing or gameplay QA."
---

# Game Playtest

Describe the repeated player decision, the feedback that teaches it and the cost of failure. For original concepts, vary one rule that changes the player's strategy. Demonstrate the difference with the same encounter under each rule. Preserve the user's chosen genre and controls.

For implementation, get one playable loop working through start, action, feedback, outcome and restart before expanding content. Keep tuning values accessible. Separate simulation time from rendering where timing matters.

Play through the actual build when possible. Try a first attempt with no prior knowledge, a boundary case and repeated restarts. Check stuck input after focus loss, pause/resume, duplicate timers and retained state. For timing-sensitive games compare the same input at different frame rates or simulated time steps. For balance use repeatable seeds where available and compare at least two plausible strategies.

Report the build, controls, sequence, expected and actual result. Separate measured behavior from judgments about fun. Recommend a specific tuning experiment with an observable outcome. Never present simulated checks as human playtesting.
