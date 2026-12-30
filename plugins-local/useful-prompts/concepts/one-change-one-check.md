---
title: One change, one check, one line in the log
when: For work that repeats until a condition is true.
source: docs/guide/07-overnight.md # What the loop does all night
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: loop iterate iteration small steps discard revert plateau progress
---

Each round makes the smallest change with a reason, and checks it on the real thing. A change that helped gets a commit. One that did not gets thrown away, and does not ride along. Each round writes one line into the log. When nothing improves any more, change the direction and do not stop. Never relax the finish condition quietly to declare a victory.

## Prompt

Work in rounds until <finish condition>. In each round: make the smallest change that has a reason, and check it on the real thing. If it helped, commit it. If not, throw it away. Then write one line into the log. When nothing improves any more, change the direction. Never relax the finish condition.
