---
title: Every stage can stop the line
when: When reports or tasks run through several agents, one after the other.
source: docs/guide/07-overnight.md # Let loops start themselves
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: pipeline automation triage reproduce fix verify scheduled stages maintenance issue bot
---

Maintenance splits into stages: triage a report, reproduce it, fix it, verify the fix. Two rules keep such a line trustworthy. Every stage can stop it: the triage can say that the behavior is expected, the reproduction can fail, and the fixer can judge the change too risky. Each of these results is useful, because it keeps bad work from the next stage. A schedule or an event can start the line, so that it does not wait for you. Every stage hands over evidence, so a person can check that the right thing was fixed before reading any code.

## Prompt

Handle <this report, or: each new report in this place, when it arrives> in stages. First triage it, then reproduce it, then fix it, then verify the fix. Each stage may stop the line: the behavior is expected, it does not reproduce, or the change is too risky. Then stop and tell me why. Each stage hands over evidence: screenshots or a video of the broken state, and the proof before and after the fix.
