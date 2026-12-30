# Reference of the Jira board

This page lists the settings and the limits of the Jira board, what a model gets, where the search looks, and when the board reads Jira.

## The configuration file

The file is `tenant.jira-board.json` in the configuration folder of the Pi. The line `config` of `pi-roam paths` names the folder. If you start Pi Roam with `--pi` or `--dir`, add that option to the command. The file can have comments.

| Key | Value | Without it |
| --- | --- | --- |
| `jira.way` | `"cloud"`, `"data-center"`, or `"demo"` | Required |
| `jira.address` | The address of your Jira, with `https`. For `localhost`, `http` works too. For Data Center, add the path when Jira has one | Required, except for the demo |
| `jira.email` | The email address of the account, or `"$NAME"` of a variable that holds it. Sessions get this variable too. Only for Cloud | Required for Cloud |
| `jira.key` | `"$NAME"` of the variable that holds the Jira token, never the token | Required, except for the demo |
| `jira.cloudId` | The ID of the site, for a Cloud token with scopes. The requests then go to `api.atlassian.com` | The requests go to `jira.address` |
| `board` | The ID of the board that opens first, as text: `"12"` | The first board of your ticked projects opens |
| `doneDays` | How many days a done ticket stays on a board without sprints, 1 to 365 | 14 |

## The rights in Jira

The account of the token needs the right to browse the project. To move, edit, assign, comment on, or create tickets, it needs each of these rights too. When a right is missing, Jira refuses the change, and the page says so.

## The settings page

The gear in the head of the board opens this page.

| For | You choose |
| --- | --- |
| The Pi | The projects that it may show and change |
| Each project | The fields on a card, in an open ticket, and in **New ticket** |
| Each project | The values that the fields of **New ticket** begin with |
| Each project | The status that finished work goes to |
| All projects together | The text of a new ticket for each type |
| All projects together | The model of the chat |

## What goes to the provider

The provider is the service that runs the model. The settings name the provider of the chat. The window of each prompt names the provider of that prompt.

| You use | The provider gets |
| --- | --- |
| The chat | Your question, and one row for each ticket: its fields and its title. The text of the open ticket, and of the tickets that the model asks for |
| **Rewrite** | The title, the type, and the whole description. The headings of your text for this type from the settings |
| **First prompt** | The text of the ticket, without the first prompt that it has already. At most 40 passages that the search found |
| **Architecture** | The text of each ticket that you ticked. At most 40 passages that the search found |
| **Start session** | The text of the ticket, **without the filter**. It goes to an ordinary session with tools |

The text of a ticket has at most 20,000 characters. It holds the ticket key, address, type, status, title, description, and last ten comments. Each comment has the name of its writer and its time. **Rewrite** does not use this text or its limit. It sends what the table says.

Before a search, the model of the chat proposes the search words. For this, its provider gets the text of the ticket for **First prompt**, and the beginning of each ticket for **Architecture**.

### What the filter takes out

The filter works for the chat and the three prompts, not for **Start session**. No pattern finds everything.

| In | It takes out what looks like |
| --- | --- |
| The words of a ticket | A key, a password, or an email address |
| Your question, and the titles on the board | The Jira token of this plugin, another token of Atlassian, a sign-in header, or an email address |
| The headings from the settings | Nothing. Write nothing private into a heading |

If something in a passage of the search looks private, the board does not send that passage. Private is a key, a password, an email address, a private network address, or a home folder.

## Which model answers

| You use | Model |
| --- | --- |
| The chat and **Rewrite** | The model of the chat, from the settings |
| **First prompt** and **Architecture** | The model of your new sessions, or one that you choose in the window |

## Where the search looks

**First prompt** and **Architecture** search in one repository. You choose it for each Jira project in the window of **First prompt**.

| Rule | **First prompt** | **Architecture** |
| --- | --- | --- |
| Which repository | The one of the ticket's project, also when the board shows another project | The one of the board's project |
| When nothing is searched | You chose no repository | You chose no repository, or a ticket that you ticked is of another project |

The window says when nothing is searched.

These are the sources of the search:

- Both read the Markdown files in the last commit of the repository.
- The full edition also reads the notes that agents keep for this folder, and what people and agents wrote in sessions there.
- The search never reads what a command printed, the thoughts of an agent, the sessions of subagents, or notes about a person.

## When the board reads Jira

| Time | What the server reads |
| --- | --- |
| Every 15 seconds | What changed on the board |
| Every 10 minutes | The whole board. After a read that missed a part, every 2 minutes |

These rules hold for each board:

- The server reads a board only while a page shows it. All open pages of a board share one read.
- When Jira does not answer, the last board stays and is marked as old. The pause between two reads then grows, to 5 minutes at most.
- When Jira asks for a longer pause, the board keeps it.

## Limits

| What | Limit |
| --- | --- |
| Tickets on a board | 2,000 |
| Tickets that the chat sees | All, up to 300. On a larger board, the first 300 that your filters show, and the open one |
| History of a ticket | The last 100 changes |
| Text that **Rewrite** can change | 20,000 characters, without pictures, tables, panels, and task lists. It refuses a longer one |
| **First prompt** in a description | 6,000 characters. A longer one can go into a comment |
| Tickets for one **Architecture** | 20 |
| **Architecture** as a comment | 30,000 characters. You can copy a longer one |

The board does not have everything that Jira has:

- It cannot start or end a sprint, and it cannot delete a ticket.
- It has no backlog and no time log, and it shows no pictures or files of a ticket.
- It cannot mark a comment as internal.
- A board with several active sprints shows only the first one.
- Subtasks and epics are not cards. The board shows an epic as a color, a filter, and a lane.
- Confluence is not in this release.

## What was tried

| Part | Tried with |
| --- | --- |
| The whole page | The demo, and a stand-in for Jira |
| The client that reads boards, tickets, and fields | One small site of Jira Cloud with four team-managed projects |
| Writing to a real Jira | Not tried |
| The page with a real Jira | Not tried |
| Company-managed projects | Not tried |
| Jira Data Center | Not tried |
