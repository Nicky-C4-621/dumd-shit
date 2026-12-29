---
name: build-slice
description: "Implement a working end-to-end feature increment from a brief, prototype or architecture decision, including integration and verification."
---

# Build a working feature slice

For collaborative builds, treat the agreed iteration as the current scope. Preserve parts the user wants to implement, and provide a clear connection point or small example if useful. Once the agreed slice is tested, show how to try it and pause for feedback before adding more. Follow an explicit request to complete the entire build.

Define a concrete example from input to visible result and one failure the user should recover from. Preserve any chosen design distinction as an acceptance criterion. Inspect the project's own commands, adjacent implementation and existing work before editing.

Connect the smallest real path across the needed layers. Reuse existing contracts and fixtures. If a dependency is unavailable, isolate the substitute at its boundary and label what remains unverified. Avoid disconnected demos when integration was requested.

Exercise the result via the actual entry point when available. Check persistence after reload or restart when promised, and check failure recovery. Run relevant automated checks and inspect the final diff for incidental changes. Finish all slices agreed for this iteration. Give a short reproduction path with expected output and identify any simulated dependencies.
