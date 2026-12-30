---
title: Write the page for the user first
when: For a package or an interface that other code will use.
source: docs/guide/04-design.md # Write the README first for shared code
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: readme tutorial documentation driven api library design backwards
---

Start with the document that a user would read. It forces the view of the caller: you describe the interface to a user who does not exist yet, and work back to the code. The document is also a concrete target, against which the agent checks its own work later.

## Prompt

First write a tutorial for how I would use <the new package>, before you write any code. Then convince me that it is better than the current one.
