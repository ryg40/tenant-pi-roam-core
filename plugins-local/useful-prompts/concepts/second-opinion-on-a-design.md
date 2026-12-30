---
title: Get a second opinion on a design
when: You have an idea or a design and want to know its weak points, or whether there is a better one.
source: docs/guide/10-recipes-and-pitfalls.md # Get a second opinion on a design
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: review my approach alternative confirm doubt other view
agents: yes
---

Your current design becomes one candidate among several. The result tells you whether the others found something better or confirmed what you had. It costs little beside a design that is expensive to reverse.

## Prompt

I want a second opinion on this approach: <design or thread>. Let several agents solve the same problem on their own. Treat my design as one candidate among theirs. Let a judge that only reads, on a model of another vendor, score all of them against the same criteria. If there is no such model, judge them yourself and say so. Then tell me whether they found something better, or confirmed what I have, and why.
