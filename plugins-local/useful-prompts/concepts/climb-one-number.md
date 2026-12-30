---
title: Improve one number, one idea at a time
when: When you want to improve one metric over many attempts.
source: docs/guide/05-build-and-clean.md # Prompt each build playbook with what you know
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: metric optimize iterate experiment hypothesis loop target score hill
---

Give the metric, a target, and the least number of attempts. The agent checks how it measures, and then freezes that. It tries one hypothesis at a time, keeps what helps and reverts everything else.

## Prompt

Improve <metric> to <target>. Make at least <number> attempts. First check the measurement: what limits the number, does it run as in production, does it stay within what the disk, the network and the processor cores can do, are the outputs correct and the errors counted, does it repeat, does it matter on the whole path that a user waits on, and does the work really happen in the measured part? Then freeze it. Try one hypothesis at a time. Keep the wins and revert everything else. Show me each attempt with its number.
