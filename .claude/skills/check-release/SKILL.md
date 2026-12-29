---
name: check-release
description: "Assess a diff or release candidate for shipping readiness, compatibility, test evidence and operational recovery. Use for final review or go/no-go decisions."
---

# Review release readiness

Identify the exact change set, target environment and promised user outcome. Review the diff against its base and inspect surrounding callers. Check for changed defaults, contracts, migration ordering, missing configuration and accidental artifacts. Separate existing failures from newly introduced ones.

Match each material risk to a check run on this revision. Re-run appropriate local checks when feasible. For stateful changes verify whether old code can read new data. Specify recovery if rollback would lose writes. Identify one signal that would reveal a failed rollout and what action to take.

Lead with blockers by impact, citing affected paths and observable consequences. Give a recommendation scoped to the evidence, distinguish unknowns from failures and list remaining checks. Review alone never authorizes publishing, deploying or merging.
