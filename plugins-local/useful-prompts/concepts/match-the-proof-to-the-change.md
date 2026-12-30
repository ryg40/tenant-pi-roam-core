---
title: Ask for a proof that you can inspect
when: It must really work, or match a reference: run the real app and show the proof.
source: docs/guide/06-verify-and-ship.md # State the finish condition up front
source: docs/guide/06-verify-and-ship.md # Verify the result and open a PR
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
source: docs/guide/08-principles.md # Steering in practice
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: verify evidence compiles build passed really works test it show me trust do not trust summary claim
---

"It compiles" is no evidence. The proof fits the change: a command line change runs the real command. A page change walks through the changed flow in the running app. When it must match a reference exactly, the agent compares screenshots with frozen reference images, and does not judge by eye. A parser or a migration replays a saved input. A speed change compares profiles before and after. A storage change reads the written value back. You can challenge an artifact without a repeat of the whole run. If the fix is already merged, ask for the same check again on the main branch.

## Prompt

Prove that it works on the real thing, not with the build log. Run <the real command or flow>, and show me <the failing and then the passing test, a video before and after, the written value read back, the profiles before and after>. If it must match <a reference> exactly, freeze the reference images first, and compare the screenshots with them by a tool, not by eye. If a check could not run, say so.
