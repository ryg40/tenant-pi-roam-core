---
title: Prove one promise in every case
when: For code where a rare order of events is costly: concurrency, retries, a state machine, a parser.
source: docs/guide/06-verify-and-ship.md # Prove a property with a formal verification skill
source: docs/guide/10-recipes-and-pitfalls.md # Prove a property tests rarely reach
source: docs/guide/01-setup.md # Accept the verification offers, or don't
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: formal verification race condition invariant model checker tla proof twice duplicate concurrency
---

Tests check the cases that somebody thought of. This checks one property in every case within a stated scope. Whether events can happen in a bad order suits a model checker over a small model of the design. Whether the code behaves for every input suits a verifier that runs on the code. If no verifier runs on your language, tests of the real code with generated inputs are the fallback, and they are a test and no proof. Show the property failing on a broken variant of the code, because a check that you have never seen fail proves nothing. A pass covers the model or the bound, not the whole system.

## Prompt

Prove this promise in every case within a scope that you state: <for example: a job must never run twice at once>. The code is <where>. Choose the tool that fits, and tell me why. If no verifier runs on this language, say so, and test the real code with generated inputs, not a model of the function that you wrote by hand. Then call the result a test, not a proof. Show me the property failing on a broken variant of the code first. If the code already breaks it, give me the shortest steps to it in the words of the code, and do not weaken the property. Do not change the product code unless I ask. Then tell me what you verified, within which bounds, and what it does not cover.
