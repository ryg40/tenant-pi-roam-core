---
title: How much rigor a task deserves
when: When you decide how much design and review a change gets.
source: docs/guide/04-design.md # How much design work does a task deserve?
source: docs/guide/01-setup.md # Keep the cost in check
agents: yes
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: effort overkill risk cost tokens process level when to review scale
---

Most changes need no design work at all. A small finished change that you are not sure about needs a skeptical review. A change that crosses functions or moves ownership needs a design first. A decision on its own, such as a name or a format, gains from several attempts. An open question that a run can answer gets a prototype. A contested design that is expensive to reverse gets a design first, from several independent attempts, and a skeptical review before it ships. A check over many parts gets one worker for each part. Work over several pull requests gets a plan, after the design.

## Prompt

Task: <task>. Before you start, pick the least process that it deserves, and say why in one sentence:
- a small, obvious edit: just do it;
- a small change that I am not sure about: a skeptical review at the end;
- it crosses functions or moves ownership: a design first, and several independent attempts at it when it is large or contested;
- a choice such as a name, a format or an algorithm: several independent attempts;
- a question that a run can answer: a prototype;
- the same check over many independent parts: one worker for each part, and one report;
- a contested design that is expensive to reverse: a design from several independent attempts, and a skeptical review before it ships;
- several pull requests: a plan, after the design is settled.
