---
description: Let several agents try to break a change, and keep only the faults that a run proves.
source: skills/interrogate/SKILL.md
source: skills/arena/SKILL.md
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
agents: yes
---

# Interrogate

Adversaries try to break a change or a design. A finding survives only when a run proves it. Report the findings. Do not apply fixes.

## Frame

The scope is what the user names. Otherwise it is the branch diff from its merge base with the base branch, through the working tree. State the intent in your own words, from the user's message, the commits, and the PR description. Ask the user when the intent is unclear.

## Fan out

Start several adversaries at the same time, on models of different vendors where you have them, and at least two. If a model is not available, use the nearest one of the same family or drop the seat, and say so. Give each one its own worktree, and copy the scope's uncommitted changes into it. If an adversary produces no output, go on without it and note it. Give each one the scope, the intent, and this brief:

> Break this change. Prove each finding with a run against the real code, such as a failing test, a repro script, or command output that shows the wrong behavior. For a design or plan, run a prototype or probe the current tree. Keep repros in your own worktree. Report each finding with a title, the exact command, the output it printed, and the output the intent requires. Leave out anything you did not run. That covers style, naming, structure, and risks that need a future change to matter. No findings is a valid result.

## Verify

Verify each finding by rerunning its command. Keep a finding when the output shows the failure and the failure breaks the intent. Drop the rest. Merge findings that share a root cause.

Do not pick one adversary as the best. Adversaries find different failures, so the verdict keeps every verified finding, not one adversary's list.

## Output

- **Intent**: the restatement.
- **Findings**: for each verified finding, the command, its output, how it breaks the intent, and the adversaries that found it. Say "no verified findings" when none survive.
- **Dropped**: for each adversary, the count of dropped findings and why.
