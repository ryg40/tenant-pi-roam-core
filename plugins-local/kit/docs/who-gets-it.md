# Who gets the kit

This page says which session gets which part of the kit, and what a guest can still see. Read it before you share a session or invite a guest.

## The rule

A session gets your parts only while nobody but owners can reach it:

| Part | Session that only owners reach | Each other session |
| --- | --- | --- |
| Command rules | Yes, with the reason of the rule | Yes, without the words of the rule |
| Language rules | Yes | No |
| Report form, skills | Yes, if its agents may work on this device | No |
| Memory | Yes | No tools, and each call is refused |

All of these must be true for the first column:

1. Each person with a role in the session, or on a thing in it, is an owner.
2. No group and no agent of another session has a role in the session.
3. No person who is not an owner has a role anywhere in this Pi, or the session is Private. The agents of a guest can write to the agents of each session that is not Private.

So one guest anywhere in the Pi takes your parts from each session that is not Private. To keep them in a session, make it Private.

The server asks the rule again for each text and each memory call.

## What a guest can still see

- **What is in the conversation already.** The rule takes back nothing that an agent wrote or read, such as a note of the memory. Share a new session, not one that you worked in.
- **The files of tenant-pi.** An agent with a shell on this device can read them like each other file. Give a guest no session with Work on This device.
- **The skills in `~/.agents/skills`.** Pi Roam itself lists them in each session. They have their own switches in Settings.

The rule does not see two cases:

- A person set the inbox of a Private session to open. Then other agents can write to it.
- An agent of another session has a role on a single thing in the session.
