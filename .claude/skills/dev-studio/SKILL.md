---
name: dev-studio
description: "Coordinate games, apps, scripts, 3D models and blueprints across discovery, design, implementation and verification. Use for multi-stage development requests or explicit studio runs."
---

# Run a feature build

Default to co-creation for open-ended builds. Treat the requested outcome as the destination across iterations. Follow explicit requests for a different pace or a complete autonomous build.

1. Start with the user's contribution. At the first consequential open choice, offer a small contrast grounded in the brief, explain the tradeoff and invite their own alternative. Ask what they want to shape or build themselves if the division of work matters. Wait for their input before committing to that direction. Skip decisions already made.
2. Build the smallest agreed version they can experience. Leave any portion they claimed to them and agree on how it connects. Handle routine research, implementation details and checks within the agreed scope.
3. Show what changed, how to try it and one specific question about what to keep or change. Pause for their response before expanding or polishing. Carry their decisions into the next iteration, keeping project choices local. Avoid repeated approvals for routine work or fully specified fixes.

Use the workflow even when tools are limited. Distinguish proposed checks from results you actually observed.

Start with one user story and an observable success condition. Respect the requested endpoint (ideas, design, review, or working software). Implement and verify the agreed scope. Keep small tasks small.

Choose relevant sibling skills below and consult their SKILL.md files when needed. Run these as passes in the current conversation. Never imply independent review from a second pass.

- Use /personal-design for new creative directions, reference-inspired projects or generic concepts. Choose style per project. Uncertain external facts → /tech-research. Unknown existing behavior → /trace-code.
- For games use /game-playtest, for apps including HTML tools use /app-experience, for scripts use /script-check and for 3D assets or blueprints use /model-blueprint. Combine where the deliverable crosses boundaries. For example, test a game model at its imported scale inside the playable scene.
- For software with costly boundary decisions use /design-architecture. Turn the selected path into a small working change with /build-slice.
- Prove behavior with /test-behavior. For observed failures use /diagnose-bug. For changed data access, privacy or permissions use /review-safeguards. For a release decision use /check-release.

Carry a compact record across passes containing the goal, chosen distinction, constraints, evidence and outstanding risk. Resolve disagreements using a concrete example or experiment. If a test contradicts the proposed design, recheck the user's requirement before changing either. Report what works, how to try it, what was verified and what remains uncertain. Avoid creating process files unless useful to the project.
