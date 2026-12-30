---
title: One coordinator for each body of work
when: When several features, migrations or cleanups run at the same time.
source: docs/guide/07-overnight.md # Run many projects in parallel
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: orchestrate manage multiple projects delegate workers coordinator lead
agents: yes
---

The coordinator writes no code. It directs other agents, which decide what can be reversed on their own instead of asking you. Give each body of work its own coordinator. Give it the earlier chats as context, the finished ones too. Ask it for a plan backed by data, and let it answer open questions with prototypes before it asks you. Several agents verify each change before it merges.

## Prompt

You are the coordinator for <body of work>. Do not write code yourself: direct other agents. They decide reversible things on their own and keep to this bar: <bar>. Read these earlier chats as context: <links>. First give me a plan backed by data. Answer open questions with prototypes before you ask me. Let fresh agents verify each change before it merges.
