---
title: Say what to achieve, not how
when: When you want to write the steps or the methods into the prompt.
source: docs/guide/02-poteto-mode.md # What goes in a prompt
source: docs/guide/02-poteto-mode.md # Leave it running
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: micromanage steps freedom better way overspecify
---

Say what to achieve, and leave the agent room for a better path than the one that you would pick. Do not list the methods that it must use, one after the other: a list written by hand often puts the steps in a wrong order or drops some. Name a method only when you want to override a specific choice.

## Prompt

I want this result: <result>. These constraints are real: <constraints>. How you get there is your choice. Tell me in one or two sentences which way you take and why, then start.
