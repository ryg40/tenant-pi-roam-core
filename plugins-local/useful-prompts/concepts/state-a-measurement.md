---
title: Give a measurement, not an impression
when: Something is slow or takes too long to load: measure it, fix the cause that a profile shows, and measure again.
source: docs/guide/05-build-and-clean.md # Prompt each build playbook with what you know
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: performance slow speed optimize latency startup fast profile
---

Say the number and where you measured it. Let the agent check the measurement first, record a profile, fix the measured cause, and measure again. Profile before you optimize. The number before gets the same check as every number after it.

## Prompt

<What> takes <1.8 s> on <this input>. First check this number: what limits it, does it run as in production, does it stay within what the disk, the network and the processor cores can do, are the outputs correct and the errors counted, does it repeat, does it matter on the whole path that a user waits on, and does the work really happen in the measured part? Then record a profile and fix the measured cause. Check every number after the fix in the same way. Show me both, and say "inconclusive" if you cannot name what limits the number, if a side did not run as in production, or if you could not check the outputs or that the work happened.
