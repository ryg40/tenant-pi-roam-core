---
title: Ask for findings, not for a fix
when: When the cause of a problem is not clear.
source: docs/guide/03-understand.md # Start with a read-only investigation
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: read only analysis diagnose root cause hypothesis evidence no changes look into
---

Editing code that nobody understands is how small regressions ship. Ask what the agent knows, which data it used, and its best hypotheses. "Which data did you use" makes it separate its evidence from its guesses. For a choice between options, ask for a recommendation with a table of the trade-offs. When the findings point at a fix, start the fix as a new task.

## Prompt

Investigate why <what happens>. Give me what we know, which data you used, and your best hypotheses. Keep the evidence apart from the guesses. Do not change any code yet.
