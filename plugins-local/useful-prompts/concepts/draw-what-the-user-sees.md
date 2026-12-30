---
title: Draw the behavior as the user sees it
when: When the person who owns the behavior has to understand a rare case.
source: docs/guide/06-verify-and-ship.md # Show the behavior as a statechart
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: diagram state chart product manager designer explain picture states offline
---

A counterexample in the terms of a model convinces you. The product manager or the designer needs it in their terms. Draw a chart of what the user sees, and generate it from the results of the checked model: only then can the picture and the model not drift apart. The rules of the reader become the rules of the model. Before you hand it over, reproduce each path to a bug in the real code, so that an error of the model does not look like a bug.

## Prompt

Draw a chart of the states that a user sees when <for example: they edit a note offline>. Write a model that a checker reads, run the checker, and generate the chart and the paths from the same results. If you have to draw by hand, compare every state, arrow and mark with those results, and say so. These rules must hold: <for example: you never see "Synced" while you are offline>. If a rule could not be checked, list it as not checked. Mark each state that breaks a rule, and give me the shortest path to it in the words of the user. Reproduce each such path in the real code before you show it to me.
