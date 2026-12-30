---
title: Several attempts, one result
when: For a decision that is expensive to change later, such as a name, a format or an algorithm.
source: docs/guide/04-design.md # Fan out attempts with `/arena`
source: docs/guide/04-design.md # How much design work does a task deserve?
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: alternatives candidates compare best of parallel options judge
agents: yes
---

One attempt at a hard design locks in the first shape that the model thought of. Let several agents try the same task at the same time, each one in its own place. A judge that only reads, on a model of another vendor, scores every candidate against the same criteria. The coordinating agent reads each one from start to end, picks a base, adds the best ideas of the others, and verifies the result. Ask for more candidates when the decision matters, and for fewer when it does not.

## Prompt

Give this task, word for word, to <5> agents at the same time, each in its own folder or worktree: <task>. This is expensive to change later. Let a judge that only reads, on a model of another vendor, score every candidate against the same criteria. Then read each candidate from start to end, pick a base, add the best ideas of the others, and verify the result. Show me how their proposals compare with yours. If no model of another vendor can run, pick the base without a judge and say so.
