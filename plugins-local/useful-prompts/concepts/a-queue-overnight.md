---
title: A queue of changes, each with its own owner
when: For several independent changes in one night.
source: docs/guide/07-overnight.md # When the night holds a queue, not a task
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: many tasks backlog batch autopilot merge parallel night several prs
agents: yes
---

Each change gets one agent that carries it from the start to the merge. No owner merges on its own verdict: fresh agents check the finished code first. A later rebase or a small fix needs one fresh verifier, and only new behavior, a new design or a large new change needs all of them again. The automatic checks have to pass on each new state too. When you want your own eyes on the work, let the agents prepare and verify everything, and merge it yourself in the morning. One change stands on another only when it builds on it.

## Prompt

Work through this queue: <list>. Each item is independent. Give each one an owner agent that carries it from the start to the end. No owner merges on its own verdict: fresh agents that did not write it check the exact change that would merge. <Merge what has a clean verdict. / Do not merge: I land them in the morning.> After a rebase or a small fix, one fresh verifier checks the new state. After new behavior, a new design or a large new change, all of them check it again. The automatic checks must also pass on each new state before a merge. Give me each change with its verdict.
