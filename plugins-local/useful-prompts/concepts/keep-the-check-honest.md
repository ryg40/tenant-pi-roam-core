---
title: Keep the check instructions true
when: When an app has changed since somebody wrote how to verify it.
source: docs/guide/06-verify-and-ship.md # Keep the verification skill honest
agents: yes
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: maintenance outdated stale docs feature list audit daily drift
---

Apps change, and lists of features go out of date. Let one agent for each feature compare the instructions with the source. They work at the same time, and only read. Then one agent uses every listed feature live. Run this at least once a day. The run ends in one of three results: clean, changed with one pull request of proven corrections, or blocked with the reason. It never changes the product. If a feature is broken, it reports that, and does not hide it with a change of the text.

## Prompt

Audit our instructions for verifying <app>: <where they are>. Start one agent for each listed feature, all at the same time. Each one reads the source of its feature and names what the instructions have wrong. It only reads: it does not use the app and changes no file. Then use every listed feature once in the running app, in one pass. End with one of three results: clean (every feature covered, nothing to correct), changed, or blocked, with the reason. For "changed", make one pull request with only the corrections that you proved, and only in these instructions. Never change the product. If a feature is broken, report it, and do not change the text to hide it.
