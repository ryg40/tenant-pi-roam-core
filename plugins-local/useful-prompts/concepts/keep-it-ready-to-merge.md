---
title: Keep an open change ready to merge
when: When a pull request collects failed checks and comments.
source: docs/guide/06-verify-and-ship.md # Drive the PR to merge-ready with Babysit
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: pull request ci green review comments conflicts babysit watch status bots
---

Take the blockers in order: conflicts, then review comments, then the checks. Be skeptical with the comments, because people and bots put real finds and noise into the same list. A real find gets a fix. Noise gets an answer that disproves it. The agent never rebases or force-pushes: such a case comes back to you. It stops when the change is ready to merge, and never merges, because that is another decision. When you want only the status, ask only for that.

## Prompt

Look after this pull request until it is ready to merge: <link>. Take the blockers in this order: conflicts, review comments, checks. Judge each comment on its own. Fix the real finds, and answer the noise with the proof that it is wrong. Never rebase or force-push: tell me which branch needs it. Do not merge.
