---
title: Load your old context first
when: When you start new work on an old topic.
source: docs/guide/03-understand.md # Rebuild your own context with `/recall`
commit: 3f7f415a493a0d5d42c8a178469f0146e8e7f6a1
search: catch me up where was I last week remember previous history resume topic
---

Your old chats have context that a fresh agent does not have. Let the agent load it first, from the recent chats and from the shared record: issues, earlier fixes, and errors that still occur. Ask for a short brief on where things stand and what comes next. Then hand over the new input. To go on with one specific chat, take over that work instead.

## Prompt

Catch me up on <topic> from <time, for example last week>. Use my recent chats in this project only, the issues, the earlier fixes and the errors that still occur. Check each pull request, branch and issue as it is now, not as the chats say. Tell me where things stand and what comes next. Then read this: <new input>.
