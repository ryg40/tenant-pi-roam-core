# What protects your token and your tickets

The board can write to your Jira and send tickets to a model. This page explains how it prevents a leak or a wrong change, and where that protection ends.

## Where your Jira token goes

The configuration file holds only the name of a variable. The Jira token itself is in the environment of your own server. The server sends it to the address of your Jira, or to `api.atlassian.com` when you set `cloudId`. The board does not follow a redirect, because a redirect could lead the token to another host. It leaves the token out of its pages, logs, and errors.

Atlassian [recommends tokens](https://developer.atlassian.com/cloud/jira/platform/basic-auth-for-rest-apis/) for simple scripts and for calls by hand. It says that apps that collect tokens do not comply with its security requirements. This plugin collects none.

Agents run programs on the same computer, so they must not get the token by accident. Two programs start without the variable: the program of a session, and the one that runs the terminals of This device. This works only while the plugin is on and can read its file. That is why the steps to [set up a real Jira](set-up.md) check both before the server gets the token. A program that runs already keeps what it has, and so do the terminals that it opens.

A program of the same user can still get the token on purpose. It can read the environment of the server from `/proc`, or the file in which your service keeps the token. If you do not trust the agents on this computer with your Jira, do not set up a real Jira there.

## Nothing is written to Jira without you

Each change needs your own action, and no session for a ticket starts by itself. The board writes only to the projects that you ticked. Jira shows each change under the name of the account of the token.

The board never sends a change a second time by itself. When the answer of Jira is lost, nobody knows whether the change arrived. A second try could make a second ticket. So the page says that the result is not known, and reads the ticket again.

## Other people keep their changes

Somebody can change a ticket in Jira while you look at it. So each change of a field or a status carries the value that you saw, and a new ticket carries the sprint. If the value in Jira is another one by now, the board writes nothing and shows you the new value.

Some changes have a rule of their own:

- **Labels.** The board sends only the labels that you added or removed, and compares nothing. A label that somebody else gave stays.
- **Moves.** A card goes only to a status of the column that you chose. When several transitions lead there, the page asks, even when they end in the same status.
- **Rewrite.** It changes nothing when the title or the description changed in Jira meanwhile.
- **First prompt.** It does not replace an older first prompt in the description that somebody changed. As a comment it replaces nothing, so the board does not compare it.

Warning: One gap remains. If somebody saves the same description in the same second as you, their change can be lost.

## The text of a ticket gives no orders

Anybody who can write a ticket can write "ignore your task" into it. The board treats that text as data:

- The page shows no HTML from Jira.
- The model of the chat and of the prompts works in a private session without tools. No text of a ticket can make it write to Jira.
- The board compares each quote in a first prompt or a design with its source. It leaves out a quote that is not there, and the window says so.

**Start session** is different. Its agent has tools, because you want it to work. Marks around the ticket say that the text is data, but a model can ignore them. The session is private, so a person who is not an owner sees neither its name nor its text. It works in an empty folder of its own.

## The filter does not find everything

Before a ticket goes to the chat or a prompt, the board takes out what looks like a key, a password, or an email address. It searches for patterns, and a password can look like any other word. For your question and the titles on the board, it looks for fewer patterns. **Start session** has no filter.

So do not use the chat, a prompt, or **Start session** for a ticket whose text the provider must not have. The reference says [what the filter takes out](reference.md#what-the-filter-takes-out).
