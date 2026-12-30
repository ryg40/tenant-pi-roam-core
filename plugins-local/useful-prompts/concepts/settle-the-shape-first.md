---
title: Settle the shape before the code
when: For a new system, or a change across several parts: compare two designs and show me one before you write code.
source: docs/guide/04-design.md # Settle the shape with `/architect`
agents: yes
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: architecture design types interfaces module boundaries before coding api
---

Let the agent trace every system that the change touches. Then it sketches two different shapes, each with types, signatures and module boundaries. For a large or contested design, several agents make their attempts on their own instead. It picks the one where each piece of state has one owner, each task has one way to do it, and the callers need to know least. The design is not sacred once the code starts: when the same workaround comes back, design again and do not patch around it. If you want to see the design before any code, say so.

## Prompt

Design <what> before you write any code. I care most about <for example: how callers use it>. First trace every system that it touches. Then sketch two different shapes with types, signatures and module boundaries. If the design is large or contested, do not sketch alone: let several agents each make an attempt on their own, and compare those. Pick the one where each piece of state has one owner, each task has one way to do it, and the callers need to know least. Show me the design before you write code.
