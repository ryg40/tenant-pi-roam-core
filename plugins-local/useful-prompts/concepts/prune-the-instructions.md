---
title: Delete instructions that change nothing
when: The rules, skills or prompts that agents load are too long: test them, and cut what does not help.
source: docs/guide/09-make-it-yours.md # Prune agent-facing prose with `/no-prose`
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: rules files too long bloat trim documentation agents ablation prose
agents: yes
---

Go through the existing instructions from the top. Turn each claim that a machine can enforce into code, a type, a lint rule or a test. Delete the claims that the code or a check already enforces. Test the rest blind, with three sets of the instructions, and delete the text that misses a bar that you set before.

## Prompt

Audit the instructions for agents in this repository: <files>. Turn each claim that a machine can enforce into code, a type, a lint rule or a test, show that each new check fails on a real violation, then delete the claim. Delete what the code or a check already enforces. Keep a rule about operations, risk or security until real code enforces it.
For the rest, set the bar first. Then run the same real task three times under each of three conditions, with fresh agents: A. all instructions, B. only those about this domain, C. only a minimal root file. The agents must not know that it is a test or that there are others. Check in the transcripts which files each one opened. Let a judge on a model of another vendor score the results without knowing the condition. Delete each text that misses the bar, and show me the scores.
