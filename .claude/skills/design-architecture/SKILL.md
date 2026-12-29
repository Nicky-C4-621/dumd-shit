---
name: design-architecture
description: "Design software architecture, service boundaries, data models or migrations where a choice affects future changes, reliability or operations."
---

# Design a software architecture

Work from a representative request, expected usage and one costly failure. Mark unknown scale assumptions. Identify who owns durable state, who can change it, and what must remain true after a partial failure.

Compare the simplest fit within the current system with a credible alternative under the same constraints. Trace both success and interruption across boundaries. Address retries, consistency, compatibility and operating burden where they affect the choice. For a greenfield project, avoid introducing a service without a concrete reason to deploy or isolate it separately.

Deliver a decision with a compact flow, example contract, main tradeoff and a measurable reason to revisit. For migrations specify compatibility order, how to verify old and new behavior, and the last safe rollback point. End with the first independently testable slice. Keep design-only requests free of implementation changes.
