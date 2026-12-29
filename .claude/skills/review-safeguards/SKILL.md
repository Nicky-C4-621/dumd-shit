---
name: review-safeguards
description: "Review defensive controls and test expected privacy, authorization and data-handling behavior in the user's own code changes."
---

# Check application safeguards

Scope the review to the user's code and intended protection requirements. Identify changed actors, resources, sensitive fields and trust boundaries. Use relevant installed specialist review guidance when the scope calls for it.

Build a small table of intended permissions and trace where each is enforced. Check that sensitive fields are minimized in responses, logs and errors, that secrets use approved storage, and that failed operations preserve the required state. Verify library usage against established guidance where needed.

Use isolated local tests with synthetic identities, fixtures and data. Assert both permitted behavior and expected denial, including unchanged state and absence of sensitive output. Keep the work defensive. Avoid live probing, exploit construction and real credentials.

Report observed control gaps with file references, impact, evidence, recommended correction and a regression assertion. Separate unverified assumptions from confirmed behavior. State review limits and avoid blanket security guarantees.
