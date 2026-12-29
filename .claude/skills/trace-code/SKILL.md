---
name: trace-code
description: "Investigate how a repository works, map callers and data flow, or locate the right change point before editing. Use for codebase research and impact analysis."
---

# Trace behavior through code

Anchor the investigation to one concrete action, input and observed output. Find the active entry point via routes, commands, registration or build configuration. Check feature flags and dependency injection before assuming a matching symbol runs.

Trace the value forward through validation, state changes, persistence, async work and presentation as relevant. Trace backward from the visible result to confirm the paths meet. Include alternate writers or consumers that could invalidate a proposed change. Look for a nearby test or analogous feature.

Return a short path with file and symbol or line references, the invariant each boundary owns, and the narrowest change site plus affected tests. Label runtime observations, static inference and unresolved branches separately. Keep research read-only unless changes were requested.
