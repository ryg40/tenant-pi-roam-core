---
title: Earn the trust before you leave a loop alone
when: Before an agent repeats work without you.
source: docs/guide/07-overnight.md # Earn the trust before the loop
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: autonomous loop unattended ready checklist trust safe automation
---

A loop that you do not trust only makes unchecked work faster. Four things must be true first. You did the task once by hand, or watched an agent do it, so you know what good looks like. The agent has the tools and signals that you would use. Every stage proves its work and can stop the line. You read a few transcripts, and turned the repeated failures into tools or checks. Until all four are true, run it while you watch.

## Prompt

I want to run this as a loop without me: <task>. Check first whether it is ready, and give me the evidence for each point:
1. I did it once by hand, or watched an agent do it, so I know what good looks like. Ask me: you cannot answer this one.
2. You have the tools and signals that I would use: <a way to verify, a profiler, the logs>.
3. Every stage proves its work, and can stop the line when the work misses the bar.
4. I read a few transcripts of earlier runs, and the failures that came back are now tools, skills or checks. Ask me about the reading, and show me the checks.
If one point is missing, say what it needs. Until then we run it while I watch.
