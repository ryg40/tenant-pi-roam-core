---
title: Vet a number before you trust it
when: Before you report a measured number or act on it, and when a number looks too good.
source: docs/guide/06-verify-and-ship.md # Vet a measured number with `/benchmark-checklist`
source: docs/guide/10-recipes-and-pitfalls.md # Vet a number before you post it
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: benchmark speedup faster percent measurement cache noise statistics performance claim
---

A number before and after is the easiest evidence to get wrong by accident. A warm cache, a debug build on one side, or work that never ran inside the timed part can each fake a speedup. Ask seven questions, and want evidence from a run for each. The verdict is faster, slower, no measurable difference, or inconclusive. It is inconclusive when nobody can name what limits the number, or when one side ran untuned.

## Prompt

Vet this number before it goes anywhere: <number, and how it was measured>. Answer each question with evidence from a run:
1. What limits the number, and why is it not double?
2. Did every side run tuned the way production runs?
3. Does the result break a physical limit, such as disk bandwidth or the count of cores?
4. Did anything fail or return a wrong output?
5. Does it repeat over alternating runs, with a median and a range?
6. Does it matter end to end, on the path that a user waits for?
7. Did the work really happen inside the timed part?
Then say: faster, slower, no measurable difference, or inconclusive. Say "inconclusive" when you cannot name what limits the number, when one side ran untuned, or when you could not check questions 4 and 7. Give the count of runs, the range, and what limits the number.
