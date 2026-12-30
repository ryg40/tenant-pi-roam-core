---
title: Migrate with the bugs included
when: Move a site, service or code to another machine or base, and prove that nothing changed.
source: docs/guide/04-design.md # Plan after the design settles
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: migration port rewrite same behavior exact identical visual regression
---

Put the bar into the prompt: the result matches the original exactly, bugs included. This keeps the migration from fixing things on the way, which would make the old and the new output impossible to compare. For a project of many days, you can keep the plan in the repository so that other agents see it. Delete it when the work lands.

## Prompt

Plan the migration of <what> to <new base>. Small pull requests that can be verified, each with <visual regression checks, a comparison of the output>. The result must match the original exactly, bugs included. Do not start the work until I say go.
