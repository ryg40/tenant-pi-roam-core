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

## Customers do not read your internal notes

In a service project of Jira Service Management, a comment is an internal note or a reply to the customer. The server decides this, not the page. Right before it writes a comment, it reads the ticket and the type of its project from Jira:

- In a service project, the comment is an internal note. The only exception is a comment that you send with the button **Reply to customer**.
- In a software project, a business project, or a project of Jira Product Discovery, the comment has no mark, because those have no customers.
- If the server cannot read the type or does not know it, the comment is an internal note, also after a press on **Reply to customer**.

Some tickets come without the type of their project. Then the server reads the project too, and checks that the ticket is still in it. If the ticket moved meanwhile, the server sends nothing.

The page keeps no choice between the two. The button that you press decides, also when you send a refused text again. Ctrl+Enter always sends an internal note.

For an internal note on Jira Cloud, the server uses the service desk API, the only one for which Atlassian documents internal notes. If this API refuses the note, the server sends the text no other way. The page says why, keeps the text of the box, and tells you that you can write the note in Jira. For Data Center, the property `sd.public.comment` of the comment says whether it is a note or a reply.

The server then reads who can see the comment from the answer of Jira. If the customer can read your internal note, or your text did not go out as a reply, the page says so. For a comment from the box, the warning stays with that draft until you send again.

Warning: One gap remains. If somebody moves a ticket from a software project to a service project while your comment is on its way, the customer may read the comment.

## Other people keep their changes

Somebody can change a ticket in Jira while you look at it. So each change of a field or a status carries the value that you saw, and a new ticket carries the sprint. If the value in Jira is another one by now, the board writes nothing and shows you the new value.

Some changes have a rule of their own:

- **Labels.** The board sends only the labels that you added or removed, and compares nothing. A label that somebody else gave stays.
- **Moves.** A card goes only to a status of the column that you chose. When several transitions lead there, the page asks, even when they end in the same status.
- **Two changes from this Pi.** The server makes the changes of one ticket one after the other: each move, each change of a field, a new text from **Rewrite**, and a first prompt in the description. Each one first reads what the one before it wrote. When two pages save another value for the same field at the same moment, the second one writes nothing and shows the new value.
- **Long texts of other fields.** The server turns the text into Markdown and back. Only when it gets the same text again, with each space and each mark, can you change it here. It checks this once more right before it writes. So a table that somebody added meanwhile stays, and the board writes nothing.
- **Rewrite.** It changes nothing when the title or the description changed in Jira meanwhile.
- **First prompt.** It does not replace an older first prompt in the description that somebody changed. As a comment it replaces nothing, so the board does not compare it.

Warning: One gap remains. If somebody saves the same field in Jira itself in the same second as you, your change or theirs can be lost, in the description and in each other field.

## The text of a ticket gives no orders

Anybody who can write a ticket can write "ignore your task" into it. The board treats that text as data:

- The page shows no HTML from Jira.
- The model of the chat and of the prompts works in a private session without tools. No text of a ticket can make it write to Jira.
- The board compares each quote in a first prompt or a design with its source. It leaves out a quote that is not there, and the window says so.

**Start session** is different. Its agent has tools, because you want it to work. Marks around the ticket say that the text is data, but a model can ignore them. The session is private, so a person who is not an owner sees neither its name nor its text. It works in an empty folder of its own.

## The filter does not find everything

Before a ticket goes to the chat or a prompt, the board takes out what looks like a key, a password, or an email address. It searches for patterns, and a password can look like any other word. For your question and the titles on the board, it looks for fewer patterns. **Start session** has no filter.

So do not use the chat, a prompt, or **Start session** for a ticket whose text the provider must not have. The reference says [what the filter takes out](reference.md#what-the-filter-takes-out).
