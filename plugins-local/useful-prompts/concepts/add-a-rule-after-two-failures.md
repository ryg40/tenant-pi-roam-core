---
title: Start with fewer instructions than you think
when: When you want to write skills or rules for your agents.
source: docs/guide/09-make-it-yours.md # Make it yours
source: docs/guide/09-make-it-yours.md # Author a focused skill
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: skill authoring when to write rule minimal begin small instructions
---

You do not need many skills on day one. Prompt plainly, watch where agents fail, and add a skill or a check when the same failure shows up twice. Text for agents has a higher bar than text for people, because a sentence that does not help becomes an instruction that some future agent follows.

## Prompt

This failure has now shown up twice: <failure, with both cases>. Write one short instruction, or better a check, that prevents it. Leave out each sentence that would not change what an agent does. Check that every file and link in it exists, and let me review it before you keep it.
