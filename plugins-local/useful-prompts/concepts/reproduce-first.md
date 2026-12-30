---
title: Reproduce it first, then fix it
when: Something is broken, lags or behaves wrongly: see it happen first, then fix it and show the proof.
source: docs/guide/05-build-and-clean.md # Prompt each build playbook with what you know
source: docs/guide/10-recipes-and-pitfalls.md # Repro and fix a report with proof
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: bug defect error repro symptom fix verify issue
---

State the symptom, and ask for a reproduction before the fix. "If it still happens on the main branch" lets the run stop early when the bug is already gone. A video lets you check the fix before you read the change.

## Prompt

<What happens, and when.> Reproduce it first. If it still happens on the main branch, fix it, and show me <a video, the output> as proof. If it does not, stop and tell me.
