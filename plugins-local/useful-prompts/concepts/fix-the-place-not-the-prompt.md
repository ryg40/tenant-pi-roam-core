---
title: Fix the repository, not the next prompt
when: Agents make the same kind of mistake again and again: change the system so that it cannot happen, not only the wording.
source: docs/guide/09-make-it-yours.md # Fix the environment with `/correct`
source: docs/guide/10-recipes-and-pitfalls.md # Stop correcting the same mistake
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: repeated mistake lint test type prevent recurring rule enforce architecture
---

A correction in the chat helps one run. A fix in the repository helps every later one. Pick the highest level that works. First make the mistake impossible with the architecture or a better data structure. Then block it with types or a lint rule whose error names the fix. Then catch it with a test. A written rule comes last, because nothing fails when an agent skips it. A mistake counts once it has happened twice.

## Prompt

Agents keep making this mistake: <mistake>. Look at recent commits, reverts and review comments for more cases of it. It counts once it has happened twice. Fix it in the repository at the highest level that works: 1. make it impossible with the architecture or a better data structure; 2. block it with types, or a lint rule whose error names the fix; 3. catch it with a test; 4. write it down. Prove that the new check fails on a real past mistake. Tell me which level you chose, and why a higher one did not work.
Keep a table beside the written rules that pairs each rule with what enforces it. A rule that nothing enforces and that is broken again gets a fix at a higher level.
