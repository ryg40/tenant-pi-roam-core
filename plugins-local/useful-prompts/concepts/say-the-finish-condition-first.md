---
title: Say the finish condition first
when: Before the work starts, when a check may end without an answer.
source: docs/guide/06-verify-and-ship.md # State the finish condition up front
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
source: docs/guide/07-overnight.md # Let loops start themselves
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: definition of done acceptance criteria when is it finished stop goal finished know
---

Put what "done" means into the first prompt, as checks that the agent can run. If a check could not run, a good reply says "inconclusive", and that is not a pass. The reply has the exact commands and their output, so you see which checks ran. A confident reply without evidence is a warning sign. A duration is no finish condition: "work on this for 4 hours" has no check that can pass or fail.

## Prompt

<The task.> It is done when all of these are true: <check 1>, <check 2>, <check 3>. Run each check against <the real project, file or app>. Show me the exact commands and their output. Give each check one result: passed, failed, or "inconclusive" when it could not run or gave no answer, with the reason. An inconclusive check is not a pass, so the task is not done with one.
