---
title: Delete only what the evidence clears
when: When old worktrees, branches or files fill the disk.
source: docs/guide/02-poteto-mode.md # Give parallel work its own machine
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: cleanup disk space full prune remove old worktrees safe delete
---

Let the agent sort every worktree by three facts first: whether it is merged, whether it has uncommitted work, and what still uses it. It deletes only what these facts clear. It stops and asks you about everything that holds uncommitted work.

## Prompt

What fills my disk? Sort every worktree of <repository> by these facts: is it merged, does it have uncommitted work, and which conversation or process still uses it. Delete only the ones that these facts clear. If something still uses one, or you cannot tell, keep it and name it. Stop and ask me about each one that holds uncommitted work.
