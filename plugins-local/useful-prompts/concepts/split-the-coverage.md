---
title: Split a large check over many agents
when: When the same check has to cover many independent parts.
source: docs/guide/04-design.md # Cover slices and races with `/swarm`
source: docs/guide/10-recipes-and-pitfalls.md # Check independent slices in parallel
source: docs/guide/10-recipes-and-pitfalls.md # The pitfalls
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: parallel fan out every package all files audit sweep workers bulk race
agents: yes
---

Each worker gets its own part and its own check, and reports PASS, ISSUES or BLOCKED. The agent that started them waits for all, and gives you one short report with the gaps, not the raw output of each worker. Use it when parallel work buys coverage, or for a race whose rule for the winner is set before it starts. It is not the way to compare designs: for that, give all agents the same task.

## Prompt

Check every <package, page, file> under <place> against <check>. One worker for each. Each worker reports PASS, ISSUES or BLOCKED, with evidence. Wait for all of them, then give me one report. Name each part that has no result.
