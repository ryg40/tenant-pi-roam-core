---
title: Ask how it works now
when: You want to know how something works today: get an explanation from the code, with no change.
source: docs/guide/03-understand.md # Trace behavior with `/how`
source: docs/guide/03-understand.md # Take over prior work with Session pickup
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: explain code architecture walkthrough subsystem onboarding flow understand
---

Ask the question that you really have. Ask for the answer at the level of a senior engineer who shows you the subsystem: what happens at run time, the main types, and the parts that are not obvious. An agent that starts to edit without this picture tends to fix the symptom at the first likely place.

## Prompt

How does <part of the system> work now? <My real question about it.> Read the code and explain it as a senior engineer who introduces me to this part: what happens at run time, the main types, and what is not obvious. Do not change anything.
