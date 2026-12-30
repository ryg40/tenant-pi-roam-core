---
title: Let others try to break it
when: Before you ship a change that you are not sure about, or a contested design.
source: docs/guide/04-design.md # Break it with `/interrogate`
source: docs/guide/10-recipes-and-pitfalls.md # Review a branch skeptically
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: adversarial review skeptical critique bugs red team challenge nitpicks attack another model
agents: yes
---

Give the change and its intent to several reviewers on different models, and let each one try to break it with a run against the real code. Different reviewers find different faults. A finding counts only when a second run of its command shows a fault that breaks the intent. Read the list of the dropped findings too: you can override the verdict. Do not spend this on a plan without code, because there is little to break.

## Prompt

Review the whole branch <branch> skeptically. Do not change anything yet. Its intent: <intent>. Let several reviewers, on different models, each try to break it with a run against the real code, each one in its own worktree. Keep a finding only when a second run of its command shows a fault that breaks the intent. No nitpicks, only an actual bug or a regression in behavior. List what you dropped, and why.
