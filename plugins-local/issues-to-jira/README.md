# Issues to Jira

This page shows the issues of your repositories beside their Jira tickets. You make a ticket from a finished issue, link an issue to a ticket, or turn a ticket into an issue or a document. Only the owners of the Pi see the page.

| You want to | Read |
| --- | --- |
| Name your issue trackers, give a key, or update from version 0.1.1 | [Set up the issue trackers](docs/set-up.md) |
| Make or link the tickets of your issues | [Bring issues to Jira](docs/issues-to-tickets.md) |
| Make an issue from a ticket | [Make an issue from a ticket](docs/ticket-to-issue.md) |
| Write down work around the code | [Write a document from a ticket](docs/ticket-to-document.md) |
| Look up a setting, a limit, or what a model gets | [Reference](docs/reference.md) |
| Know what prevents a second ticket, and where your keys go | [What protects your tickets and keys](docs/protection.md) |
| Show the ticket card in your plugin, or change this one | [Work on the plugin](docs/develop.md) |

## Open it

- **The page.** Press **Issues to Jira** in the title bar. If the plugin `tenant.bar` is on, press **Pages** first. The address is `/?app=tenant.issues-to-jira.issues`.
- **Beside a session.** Press **+**, then **Issues to Jira**. The panel shows the issues of the folder in which the session works.
- **At an open ticket of the Jira board.** The part **In the repository** shows its issues and documents.

## What it needs

- The plugin `tenant.jira-board`, which has the connection to Jira. Until that works, you can only write drafts and copy them.
- The plugin `tenant.hc-window`, to list the repositories of your spaces. Without it, you name a repository yourself, and an issue from a ticket needs [a repository with a linked ticket](docs/ticket-to-issue.md#before-you-begin).

Nobody has tried this version with a real Jira. Begin with [a ticket in a test project](docs/set-up.md#make-a-first-ticket).

## Set it up

Follow [Set up the issue trackers](docs/set-up.md).

## From a ticket to a document

See [Write a document from a ticket](docs/ticket-to-document.md).

## The card for other plugins

See [Show the ticket card in your plugin](docs/develop.md#show-the-ticket-card-in-your-plugin).
