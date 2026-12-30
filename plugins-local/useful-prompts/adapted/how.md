---
description: Explain how a part of the code works now, for a senior engineer who does not know it.
source: skills/how/SKILL.md
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
agents: yes
---

# How

Explore the codebase to answer "how does X work?" questions.

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

Start one agent that only reads and that explores and explains in one pass. Give it the user's question and this brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. You have read-only access to the codebase.

## 2. Present

Present the output of that agent. Light edits for clarity or context from the conversation are fine. Do not substantially rewrite it.
