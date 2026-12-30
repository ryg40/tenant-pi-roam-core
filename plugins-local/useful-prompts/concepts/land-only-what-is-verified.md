---
title: Land only what somebody else verified
when: When several changes that build on each other are ready to merge.
source: docs/guide/06-verify-and-ship.md # Land the stack with Shipping
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: merge release ship stack order green safe independent verify
agents: yes
---

Green is not the same as safe. One fresh agent for each change proves its behavior live, and the one who judges a change is never the one who wrote it. Then merge one at a time from the bottom, and stop at the first change that is not verified. A verified change above it waits, because its merge would pull the gap in below it.

## Prompt

Land these changes, which build on each other: <list, from the bottom>. Before you merge anything, let one fresh agent for each change prove its behavior live. It must not be the one who wrote it. Then merge one at a time from the bottom. Stop at the first change that is not verified, and tell me what breaks the chain.
