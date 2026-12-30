---
title: Switch tasks with a clear break
when: When you change the subject in a long chat.
source: docs/guide/02-poteto-mode.md # Switch tasks with "new task"
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: change topic new subject context mixes up old task
---

A long chat collects context from the last task. When you change the subject, say so with "new task". Without these words, an agent in the middle of a feature tends to take your question as the next step of that feature. Add "do not change any code yet" when it is a question.

## Prompt

New task. Find out why <what you see>. Do not change any code yet.
