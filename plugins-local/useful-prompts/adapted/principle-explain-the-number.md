---
description: Before you trust, report or act on a number you measured, find what limits it.
source: skills/principle-explain-the-number/SKILL.md
source: skills/benchmark-checklist/SKILL.md
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
---

# Explain the Number

- **Write the decision before you run.** Name the result that would change it, and the noise floor. Stop when the run-to-run spread is larger than the effect.
- **Ask "why not double?"** Name the resource or code path that bounds the result, from a profile or counters taken during a run. A guess from reading the code is not a limiter.
- **List what else the number could be measuring** (errors, skipped or cached work, code that never ran, an untuned side, noise, a piece too small to matter) and rule out each one with evidence.
- **Keep the run count, the spread, and the limiter with the number.**

For a performance number, answer these seven questions with evidence from a run, not a guess about the code:

1. **Why not double?** Name what limits the number. Profile in a run that you do not report, because a profiler slows the work down.
2. **Was it tuned?** Every side runs the way production runs it: release build, production settings, the same versions and data. If a side ran untuned, tune it and measure again before you pick a winner.
3. **Did it break limits?** Compare with disk and network bandwidth, the count of cores, and the time that the changed piece took. A result past a limit measured something other than the work.
4. **Did it error?** Count failures, and check that the outputs are correct, not just present.
5. **Does it reproduce?** Run each side at least 5 times, alternating. Report the median and the range. A gap smaller than the variation between runs is no measurable difference.
6. **Does it matter?** Measure the end-to-end path that a user waits on, and give the result as a share of it.
7. **Did it even happen?** Confirm that the work ran inside the timed region and that the code used the result.

The verdict is faster, slower, no measurable difference, or inconclusive. It is inconclusive when you claim a difference but cannot name the limiter, when a side ran untuned, or when you could not check questions 4 and 7. Name the gap.

For a quick ballpark the user asked for, one run is enough. Still check questions 4 and 7, and say that it is one run. Skip the rest unless that run looks wrong. A choice between options is never a ballpark.

For an eval result, ask whether every run did the task, whether the gap holds across trials and models, and whether the scenario matters.
