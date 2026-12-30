---
title: Let the agent convince you
when: When a summary is not enough, or when you doubt a choice of the agent.
source: docs/guide/03-understand.md # Actually understand it with `/teach`
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: explain justify argue teach me understand change trade-off why did you
---

"Convince me" turns an explanation into an argument that you can test. Ask for a plain explanation that builds up diagram by diagram. It works on the agent's own choices too. An agent that has to explain its work must read the code and back each claim with evidence.

## Prompt

Teach me how <this change> works, in plain words, diagram by diagram. Back each claim with evidence from the code or from its history. Convince me that it fixes the cause and not the symptom. Why did you do it this way and not with <other way>? What did you trade off, and why?
