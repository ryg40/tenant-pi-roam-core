---
title: Get the cause from a recording, without a fix
when: For a leak, a busy processor, a visual glitch, or a profile that you already have.
source: docs/guide/05-build-and-clean.md # Prompt each build playbook with what you know
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: profile trace performance leak cpu memory slow flame graph diagnose
---

Sometimes you want the cause before any fix. For a live symptom, let the agent measure inside the running process, not guess from the source. For a profile that you already have, let it read that file and lead the hot spot back to the source lines. Ask for a diagnosis only.

## Prompt

Here is <a profile or trace of the problem, or: the running process that shows it>. Tell me what causes <the leak, the busy processor, the glitch>, how you know it, and which source lines own it. If it is a profile of something slow, tell me where the time goes. No fix yet.
