---
name: script-check
description: "Develop and verify automation scripts, batch operations and command-line tools with safe reruns, clear failure behavior and realistic fixtures."
---

# Script Check

Define inputs, outputs, side effects, target shell or runtime and what a second run should do. Work through a representative invocation before choosing flags. For batch changes separate selection from mutation so preview and execution target the same items.

Test with a temporary fixture tree or disposable data. Include an empty selection, spaces in names, duplicate destinations and a failure partway through when applicable. Compare before and after inventories, including untouched files. Run twice and verify the intended behavior on the second run. Check exit status and distinguish machine-readable output from diagnostics.

For destructive operations expose the proposed scope and collision policy. Avoid running on real data during testing. For external integrations use test doubles or an authorized test environment and state what they omit.

Deliver a copyable example, expected effect, recovery steps for partial changes and evidence from the fixture run.
