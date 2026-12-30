---
title: Write the failing test first
when: For a bug that a cheap local test can show.
source: docs/guide/05-build-and-clean.md # Write the failing test first with `/tdd`
source: docs/guide/10-recipes-and-pitfalls.md # Fix a bug through a failing test
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: tdd test driven unit red green regression
---

Write the smallest test that fails for the intended reason, then the fix, then run the test again. "If there is a cheap test" matters: a test forced through brittle mocks proves less than a run of the real command. Then use the closest check that can run, and say so.

## Prompt

Reproduce <the bug> first. If there is a cheap way to test it, write the smallest test that fails for that reason. Then fix it and run the test again. If the test would need a large setup or brittle mocks, say so, and use the closest check that can run.
