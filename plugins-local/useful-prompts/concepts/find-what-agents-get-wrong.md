---
title: Make the repository easier for agents
when: When agents make the same kind of mistakes in a repository.
source: docs/guide/07-overnight.md # Run many projects in parallel
agents: yes
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: agent friendly refactor architecture review comments history mistakes repository
---

The history shows the mistakes that agents make most: read past commits and review comments. Ask for a plan backed by real data, and approve it before the work starts.

## Prompt

Refactor this repository so that its architecture is easier for agents. Look at past commits and review comments to find the mistakes that agents make most here. A kind of mistake counts once it has happened twice. Use my past chats for context. Answer open questions with prototypes instead of asking me. Come back with a plan backed by real data. Start only after I approve it, let fresh agents verify each change, and ask me whether you may merge or whether I land the changes myself.
