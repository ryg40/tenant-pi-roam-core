---
title: Give each parallel agent its own place
when: When several agents work on one repository at the same time.
source: docs/guide/02-poteto-mode.md # Give parallel work its own machine
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
source: docs/guide/08-principles.md # Steering in practice
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: conflict overwrite same files branch worktree isolation collide ports multiple agents
---

Several agents on one computer fight over the files, the ports and the build output, and nobody can tell which agent changed what. The cleanest separation is a machine and a branch for each one. When the work has to stay on one computer, give each task its own branch and worktree (a second folder of the same repository). Worktrees cost disk space and other resources of the machine, so a laptop runs only a handful at once.

## Prompt

New task. Make a fresh worktree with its own branch from <base>, and work only there: <task>. If you start more than one attempt, give each attempt its own worktree. Do not use locks.
