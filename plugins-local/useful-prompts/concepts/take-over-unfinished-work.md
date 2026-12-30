---
title: Take over unfinished work
when: Go on with work that another agent or an earlier session left unfinished.
source: docs/guide/03-understand.md # Take over prior work with Session pickup
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: resume continue branch handover previous session pick up abandoned
---

Treat the trail of the earlier work as the authority. Let the agent rebuild the state of the branch and the decisions, and name the point where it goes on. It checks the inherited claims against the original goal, and does not work everything out again.

## Prompt

Take over this branch: <branch>. Read the log of decisions, find out what is done, and tell me the point where you go on. Check the inherited claims against the original goal: <goal>. Then continue from that point. Do not redo finished work.
