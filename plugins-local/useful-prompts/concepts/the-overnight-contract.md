---
title: The overnight contract
when: When you go away and the work should go on without you.
source: docs/guide/07-overnight.md # The overnight contract
source: docs/guide/02-poteto-mode.md # Leave it running
source: docs/guide/10-recipes-and-pitfalls.md # Keep a run honest while you're away
source: docs/guide/07-overnight.md # Let loops start themselves
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: autonomous unattended night sleep away long run alone keep going
---

A good handoff has the goal, the finish condition, the permissions and a way out. "I am going to bed" tells the agent to stop asking and to keep going. "Done means" turns the goal into checks that every round can run. Give the permission that it would else wait for, and keep back what cannot be undone. The way out lets it stop at a true dead end and write up why, which is better than hours of a goal with a new meaning. The short form works once the task and the finish condition are in the conversation.

## Prompt

I am going to bed. <Task>, in a fresh worktree from <base>.
Before any code, write down the phases of the run, each with its check.
Done means: <check 1>, <check 2>, <check 3>. Keep going until all of them pass, and never relax one of them.
Keep a log of your decisions that I can audit in the morning. Do not ask me before you commit. Leave for me what cannot be undone: a force-push to a shared branch, a deploy, deleted data, a message to customers.
If you are truly stuck after a few hours, stop and write up why.
