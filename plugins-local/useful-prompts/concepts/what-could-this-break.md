---
title: Ask what a small change could break
when: For a small change that you do not fully trust.
source: docs/guide/06-verify-and-ship.md # State the finish condition up front
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: impact side effects blast radius safe risk elsewhere depends
---

Let the agent look for what the change could break in other places. It finds the one fact that makes the change safe, and proves this fact by running code, not by arguing for it.

## Prompt

What could this change break in other places? <diff or branch>. Find the one fact that makes it safe, and prove that fact by running code, not with an argument. If you cannot prove it, say "unproven".
