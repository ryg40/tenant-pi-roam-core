---
title: Clean the change before you commit
when: Before each commit, not after the review.
source: docs/guide/05-build-and-clean.md # Clean before you commit
source: docs/guide/05-build-and-clean.md # Strip the comments with `/no-comments`
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: slop tidy diff dead code comments guards unrelated padding review
---

Cleanup is not optional polish. A change with comments that only narrate and with defensive code without a use reads as unfinished, and the extra code is where the next bug hides. When the change feels padded, say it before the commit.

## Prompt

Clean this change before you commit it. Remove the comments that only narrate, the guards that nothing supports, the dead paths for compatibility, and the edits that have nothing to do with the task. Then tighten the text of the description.
