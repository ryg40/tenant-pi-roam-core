---
title: Teach the agent to drive your app
when: When you still check each result of an agent by hand.
source: docs/guide/06-verify-and-ship.md # Create a project verification skill
source: docs/guide/01-setup.md # Accept the verification offers, or don't
source: docs/guide/06-verify-and-ship.md # Verify the result and open a PR
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: verification end to end test browser automation launch screenshot self check bottleneck
---

Verification is the slowest step in most agent work, because it usually waits for a person. An agent that can check its own work goes on until the check passes. So write instructions once for how an agent starts the app, checks that it is healthy, uses a feature as a user does, keeps the evidence, and cleans up. Add a list of the features, with the result that proves each one. Prove the instructions once from start to end before you use them, and check that the evidence is still there after the cleanup. If that proof fails, do not use them. Keep them in the repository, so that everybody drives the app the same way.

## Prompt

Write instructions with which any agent can verify <app> the way a user would use it. Work it out from the repository, and ask me only what the code cannot answer. Use a test tool that the project already has before you add another one. Give the exact steps to start the app, to check that it is healthy, to use a feature, to keep evidence, and to clean up. Say whether two copies can run side by side. Add a list of the features, with the result that proves that each one works. Then follow your own instructions once from start to end with one feature, and check that the evidence is still there after the cleanup. If that fails, fix the instructions before you give them to me.
