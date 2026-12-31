# What protects your tickets and keys

This page explains how the plugin prevents a second ticket and where your keys go, and where that protection ends.

The plugin writes to Jira or to a tracker only when you press a button, and one press makes one ticket. An agent of a session cannot use the plugin.

## No ticket twice

A lost answer does not say whether Jira made the ticket. A second try could make a second one, so the plugin never tries again by itself.

The ticket gets the ID of its draft. **Look in Jira** searches for it among the tickets that your account made since then. Atlassian writes that this search can be minutes behind, so an early look proves nothing. Before you send again, the plugin looks once more. While a draft has a lost answer, no other draft of its issue goes out.

If Jira makes or shows the first ticket only after that last look, there are two.

A new issue carries a mark at the end of its text, which no reader sees. **Look in** finds the issue by it.

## Where the keys go

The server sends the key to the address in your file, and follows no redirect.

If a tracker repeats the key in an error, the plugin cuts it out, also in Base64, and each email address too. It does not recognize a piece of the key without its start, or another form such as hex.

New sessions and the terminals of This device start without the variables, under [the same conditions as for the Jira token](../../jira-board/docs/protection.md#where-your-jira-token-goes). Programs that run already keep them.

Git and the hooks of the repository for documents get only `PATH`, `HOME`, and `XDG_CONFIG_HOME` of the variables of the Pi.

## The agent that writes a draft

The agent works in a private session, which is archived after the answer. All its tools are blocked, and it gets the issue as data. Its answer must have exactly the fields that were asked for, or nothing changes.
