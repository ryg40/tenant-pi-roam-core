---
title: Check that an old proof still fits the code
when: After merges and refactorings in code that has a formal check.
source: docs/guide/06-verify-and-ship.md # Prove a property with a formal verification skill
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: formal verification stale drift model outdated maintain rerun
---

A check can go on passing for code that is gone. So note which code each check covers, and the commit where they last matched. After a merge or a refactoring, update the verification from the code, run it again, and show that each updated check can still fail. Say for each failure whether the verification is out of date or the code has a bug.

## Prompt

The code behind this formal check has changed: <check and code>. Update the verification from the code as it is now, and run it again. Change only the verification, never the product code, and do not weaken the property to make it pass. Show me that each updated check can still fail. For each failure, tell me whether the verification was out of date or the code has a bug.
