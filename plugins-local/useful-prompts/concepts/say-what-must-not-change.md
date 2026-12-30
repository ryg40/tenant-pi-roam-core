---
title: Say what must not change
when: For a new feature or a refactoring in code that people use.
source: docs/guide/05-build-and-clean.md # Prompt each build playbook with what you know
source: docs/guide/01-setup.md # Run your first task
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: refactor restructure keep behavior identical byte output safe feature flag regression
---

A prompt for a feature states the new behavior and what must stay the same. A prompt for a refactoring fixes the behavior before the structure moves: record the output first, and compare it after.

## Prompt

<Add this, or move this.> <The current output> stays byte for byte the same. Record it first, and prove after the change that it is the same. Verify <the new form and the old form>.
