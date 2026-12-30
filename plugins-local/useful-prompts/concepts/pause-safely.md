---
title: Pause so that another chat can go on
when: When you stop a run on purpose, go offline or restart the program.
source: docs/guide/07-overnight.md # The overnight contract
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: stop interrupt restart resume later save state checkpoint handover
---

Tell the agent to pause. It finishes the current step or backs out of it, commits a checkpoint of the unfinished work, and writes a note for the restart. A fresh chat goes on from that note.

## Prompt

Pause here: I am about to <go offline, restart>. Finish the current step or back out of it. Commit a checkpoint of the unfinished work. Then write a note from which a fresh chat can go on.
