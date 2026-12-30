---
title: Sharpen a prompt before you send it
when: When you are not sure that a prompt aims at the right thing.
source: docs/guide/02-poteto-mode.md # What goes in a prompt
source: docs/guide/10-recipes-and-pitfalls.md # Sharpen a prompt before you send it
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: improve my prompt rewrite better deeper expert professional
---

Ask the agent what a top professional would do that you did not ask for. Ask which raw material they would start from, which methods and tools they would use, and what other than you or the agent would show that the result is right. Then it rewrites your prompt to ask for exactly that: deeper, not bigger. It does not do the task. Read the rewrite, then send it.

## Prompt

Do not do this task yet. Make it deeper, not bigger: <task>.
Tell me what a top professional would do here that I did not ask for, the rawest material that they would start from, the methods and tools that they would use, and what other than you or me would show that the result is right.
Then rewrite my prompt so that it asks for exactly that. In the rewrite, ask for a prototype of each choice that an experiment can settle, and for a recommendation from what it showed. Leave the choices about the product and about taste to me.
