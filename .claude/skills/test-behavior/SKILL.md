---
name: test-behavior
description: "Design, write or run regression, integration, exploratory and usability tests for a feature or change. Use for QA, missing coverage or acceptance testing."
---

# Test observable behavior

Derive expected outcomes from the requirement or independent contract before reading assertions in existing tests. Rank scenarios by consequence and likelihood. Include a realistic happy path and target the most revealing boundary such as empty input, repeated submission, interrupted write, timezone change or stale state.

Choose the cheapest layer that observes the real failure. Keep at least one check across the seam most likely to break. Use deterministic fixtures and isolated state. For interfaces, exercise relevant keyboard, narrow screen, error and recovery paths. For APIs check resulting state as well as the response.

When implementing tests, demonstrate that a regression check fails for the intended reason against prior behavior when feasible without disturbing user changes. Run focused checks, then relevant broader checks. Investigate flaky results before calling them fixed. Report observed versus expected behavior, commands and results, and unexecuted scenarios separately. A test plan alone is never a passing run.
