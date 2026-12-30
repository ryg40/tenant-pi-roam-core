---
title: Let the agent restate the problem first
when: For a long thread, a vague bug report, or a task that can be misread.
source: docs/guide/02-poteto-mode.md # What goes in a prompt
source: docs/guide/10-recipes-and-pitfalls.md # Restate a noisy report before touching code
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: misunderstood wrong thing understand me repeat back noisy unclear report
---

Make the restatement the first step. A misreading then shows before any code exists, and it costs one message to correct instead of one wrong fix. Keep your own theory to yourself until the agent has stated its own.

## Prompt

Read this: <thread, report or link>. Restate the underlying issue in your own words, in plain English. Also say what you think my goal is. Do not change any code yet.
