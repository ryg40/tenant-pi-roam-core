---
title: Do not fix the instructions in the middle of a task
when: When a skill or a rule misbehaves while you work on something else.
source: docs/guide/09-make-it-yours.md # Build a bot UI with `/make-bot-ui`
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: tangled separate change instructions misbehave keep moving
---

Fix it in its own change, and keep the task moving. A change of the instructions that ships inside a feature is invisible to the review and impossible to judge.

## Prompt

Do not change <the skill or rule> now, although it misbehaves. Note what went wrong, and go on with the task. We fix it in its own change afterwards.
