---
title: Build the tool instead of doing it by hand
when: When an agent does the same thing by hand again, or writes one throwaway script after another.
source: docs/guide/06-verify-and-ship.md # Create a project verification skill
source: docs/guide/08-principles.md # The 24, briefly
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: automate script cli repeat lever helper command line reusable tokens
---

Ask the agent to write the tool that it wishes it had. A reviewer can run it again. If a script can do a step the same way every time, use the script, and keep agents for the decisions that need judgment. A command line tool that agents use well has a few commands that fit together and each do real work. It has a dry run for everything that destroys, error messages that say what to do instead, a rich help text, and output that a machine can read.

## Prompt

You keep doing <this> by hand. Write a small command line tool for it, and use the tool from now on. A few commands that fit together, each one doing real work. A dry run for everything that destroys something. Subcommands that show the features step by step, not all at once. Error messages that say what to do instead. A rich help text. Output that a machine can read, such as JSON.
