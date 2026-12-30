---
title: Plan only after the design is settled
when: Turn a design or a roadmap into small steps or tickets, each with its own proof, before the work starts.
source: docs/guide/04-design.md # Plan after the design settles
source: docs/guide/10-recipes-and-pitfalls.md # Turn a settled design into a plan
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: roadmap steps milestones breakdown phases planning
---

Do not polish a plan that no code has tested. First settle the open questions with prototypes. Then ask for one section for each pull request, and each one ends in a proof that the change works. A green test suite alone is not that proof. The plan is the result: the work starts only when you say go.

## Prompt

Turn this design into a plan: <design>. Settle the questions that are still open with prototypes first. Small pull requests that can be verified, each with its own steps for the proof. Passing tests alone are not a proof. Do not start the work until I say go.
