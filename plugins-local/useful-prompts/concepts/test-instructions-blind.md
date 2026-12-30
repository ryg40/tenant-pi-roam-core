---
title: Test a change of instructions blind
when: Before you keep a change of a skill or a rule, your own or one from somebody else.
source: docs/guide/09-make-it-yours.md # Test a skill change blind
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: eval evaluate experiment compare skill prompt a/b judge blind variants
agents: yes
---

A change of the instructions affects every future session, so test it like an experiment. Both variants get the same task. An agent that knows that it is tested behaves differently, so it gets a task that looks normal and never hears of the test or of the others. One judge scores all results under neutral names. Look at which files each agent really read, not at what it says. Read every result yourself before you accept the verdict. If you disagree with the judge, suspect the criteria first.

## Prompt

Test this change of <the instructions> before we keep it: <change>. Give both variants the same real task, in clean folders. The agents must not know that it is a test or that there are others. Let one judge score all results under neutral names against criteria that you write first. Check in the transcripts which files each agent really read, and do not ask them. Show me every result, not only the verdict.
