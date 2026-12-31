---
name: diagnose-bug
description: "Reproduce a reported software defect, isolate its root cause and verify a fix. Use for crashes, intermittent failures, incorrect results or failing tests."
---

# Diagnose a software defect

Capture the smallest reproducer with input, environment, expected and actual outcomes. For intermittent issues record frequency and control clock, ordering or random seed where possible. Preserve the original failure evidence without sensitive data.

Trace the first point where state diverges. Pick competing explanations and run a check that distinguishes them. If reproduction fails, report the missing condition and best next observation without claiming a cause.

When a fix is requested, add a regression check at the observable boundary, confirm the failure, repair the responsible invariant and rerun with a nearby unaffected case. Avoid hiding failures with arbitrary delays, swallowed errors or weakened assertions. Summarize the causal chain and evidence for the repair.
