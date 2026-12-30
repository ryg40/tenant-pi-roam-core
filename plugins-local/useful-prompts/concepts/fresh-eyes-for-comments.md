---
title: Let fresh eyes judge the comments
when: Before a review, for the comments that an agent wrote.
source: docs/guide/05-build-and-clean.md # Strip the comments with `/no-comments`
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: code comments remove reviewer author second pair explain
agents: yes
---

An author defends its comments, so another agent should judge them. Only a few kinds stay: license headers, the documentation of a public interface, links that explain what code cannot, and behavior that a dependency from outside forces and that you cannot change. Everything else goes. A surprise in your own code is a sign to change that code. When a comment claims a constraint, such as "do not remove", offer to put the claim into a type, a test or a lint rule.

## Prompt

Let an agent that did not write this change judge its comments: <diff or files>. It only reads. These stay: license headers, the documentation of a public interface, links that explain what code cannot, and behavior that a dependency from outside forces and that we cannot change. All other comments go. Where a comment explains a surprise in our own code, it flags that code. Check each flag, and fix the cause only for the flags that you accept. Where a comment claims a constraint such as "do not remove", offer me a type, a test or a lint rule for it.
