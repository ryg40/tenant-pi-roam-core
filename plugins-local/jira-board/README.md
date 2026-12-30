# Jira board

A board of Jira as a page of Pi Roam, for the owners of the Pi only. It shows the real columns of the board in Jira, with their order and their limits. You move cards, change tickets, write comments and start a session for a ticket. It is for daily work.

The page is `/?app=tenant.jira-board.board`, behind the board icon in the title bar. The address names the board and the open ticket, so you can keep it as a link.

## Try it without Jira

Write this into `tenant.jira-board.json` in the config folder of the Pi (`pi-roam paths` names it):

```json
{ "jira": { "way": "demo" } }
```

The demo has three boards with made-up tickets in the memory of the server. Each action works there. Its workflow also refuses some moves, asks for a way or needs a field, and its people move a card now and then. A restart brings the first state back.

## What you can do

- **See the load.** Each column has its count and its limit. The line at the top puts the time of the sprint over the work that is done; a board without a sprint shows its work by columns.
- **See what waits.** The short ticks at the lower edge of a card are the days since its status changed between "to do", "in progress" and "done".
- **Move a card.** Take it by hand and drop it at its place. A column into which Jira has no way fades during the drag. When Jira refuses, the card goes back and carries the reason.
- **Use the keyboard.** The arrow keys go from card to card and Enter opens one. Space takes a card, the arrow keys carry it, Space drops it and Escape brings it back. `m` opens the menu of a card, where you also find "Open in Jira".
- **Use a phone.** One column fills the screen, and a swipe goes to the next. Hold a card to take it, then rest it on the name of another column.
- **Find cards.** Search with `/`, filter by persons, epics and types, and sort the board into lanes by epic or by person. The browser remembers this for each board.
- **Ask in the line under the columns.** "Show only what is late", "Move the scanner tickets to Done": the chat changes what the board shows at once, and proposes changes of tickets, one press for each. Nothing is written to Jira without that press.
- **Work in a ticket.** A press on a card opens it beside the board: change its fields, read its comments and its history, write a comment with Ctrl+Enter.
- **Make a ticket** with "New ticket" or `c`. Beside the terminals of `tenant.hc-window` the key works only while the board is what you used last.
- **Let a model help with a ticket:** rewrite it, write a first prompt for an agent, or make a design from several tickets ([below](#three-prompts-for-a-ticket)).
- **Start a session** for a ticket. Its agent gets the ticket and is asked for a short summary first.
- **See what it saves.** The page "Savings", behind a button in the settings, estimates what your steps in Jira would have cost with an AI assistant.
- **See others work.** A card that was moved in Jira flies to its new place and says so.

## Three prompts for a ticket

An open ticket has their buttons under "Let an agent help". In the line under the columns, type the name instead, with a key or for the open ticket: `/rewrite TIDE-12`.

| Button | Name | What you get | What your press writes |
| --- | --- | --- | --- |
| Rewrite | `/rewrite` | The title and the description in clearer words, beside the old ones. Below: what the new text lost, and what the ticket does not say | The new title and description. With a second button, the open questions as a comment |
| First prompt | `/sharpen` | What the agent of a teammate needs to start: the task, where to begin, what is known, what is not confirmed. Each quote has its source | The text at the end of the description, in place of an older one. When it is too long there, a comment |
| Architecture | `/architecture` | One design from up to 20 tickets that you tick: requirements with the words of their ticket, the design, decisions, steps and open questions | A comment on one ticket. You can also copy the text |

- **Read the text before you press.** Everybody who can open the ticket can read it. Take the tick off a quote from a passage that they should not see, and have the text written again. The quotes of tickets in "Architecture" have no tick: leave that ticket out and have the text written again, or do not post the comment.
- **Quotes are checked.** One that is not in its ticket or passage is left out, and the window says so. "First prompt" names a document that your team has too, and does not quote it.
- **"Rewrite" leaves pictures, tables, panels and task lists** as they are, below the new text. It refuses when the rest, which it can change, has more than 20,000 characters.
- **"Close" ends the work** and the question to the model, also directly after "Write". "Architecture" goes on when only the link to Pi is lost, for example when a phone sleeps, and keeps its last result for you.
- **The model:** "Rewrite" takes the model of the chat. The other two take the model of your new sessions, or one that you choose in the window.

**Where "First prompt" and "Architecture" look:** in the repository that you choose for a Jira project under "First prompt". "First prompt" takes the repository of the project of the ticket, also when the board shows another project. "Architecture" takes that of the board, and searches only when every ticket that you ticked is of the project of the board. They read the Markdown files in its last commit. The full edition also reads the notes that agents keep for this folder, and what people and agents wrote in sessions there. It never reads what a command printed, thoughts, subagents or notes about a person. Without a repository neither searches. The window says when nothing is searched.

## What goes to the provider of the model

The settings name the provider of the chat, and the window of each prompt names the provider of that prompt.

| You use | It gets |
| --- | --- |
| The chat | Your question, the lines of the board, and the text of the open ticket and of those that the model asks for |
| "Rewrite" | The title, the type and the whole description of the ticket, and the headings of your text for this type from the settings |
| "First prompt", "Architecture" | The text of the tickets, and at most 40 passages that the search found. "First prompt" leaves out the first prompt that the description has already. Before a search, the provider of the chat gets the text for the search words: of one ticket all of it, of several the beginning of each |
| "Start session" | The text of the ticket **without the filter** below, in an ordinary session with tools |

**The text of a ticket** is its key, address, type, status, title, description and last ten comments with the names of their writers, up to 20,000 characters. This counts for "Start session" too, but not for "Rewrite", which sends what the table says.

These rules are for the chat and the three prompts, **not for "Start session"**:

- **Taken out first:** what looks like a key, a password or an email address in the words of a ticket. In what you type and in the titles of the board, only the key of this plugin, tokens of Atlassian, sign-in headers and email addresses. Out of the headings from the settings, nothing: write nothing private into a heading.
- **A passage stays here** when something in it looks like a key, a password, an email address, a private network address or a home folder.
- The model works in a private session without tools. No text of a ticket can make it write to Jira.

**No pattern finds everything.** Use neither the chat, nor a prompt, nor "Start session" for a ticket whose text the provider must not have.

## Set up a real Jira

1. Write `tenant.jira-board.json` as below, in the config folder of the Pi.
2. Put the key into the variable that the file names, for the service of the Pi only, and restart the service.
3. Open the board. Its settings open by themselves until a project has a tick. Tick the projects that this Pi may show and change, then choose "Open the board". All others are refused. The gear in the head of the board leads back to the settings.
4. Make one ticket in a test project first, and look at it in Jira.

```jsonc
{
	"jira": {
		"way": "cloud",
		"address": "https://jira.example.com",
		"email": "ada@example.com", // or "$NAME" of a variable
		"key": "$JIRA_TOKEN" // the name of a variable of the server, never the key
	},
	"board": "12", // the board that opens first (the first one)
	"doneDays": 14 // how long a done ticket stays on a board without sprints
}
```

- **Jira Cloud:** an API token of the account. For a token with scopes also set `cloudId`, the id of the site.
- **Jira Data Center:** `"way": "data-center"`, `address` and `key` with a personal access token, and no `email`.
- **A file from 0.5.0 with the line `project`:** take the line out before the first start of the new version, and tick the projects after it. The new version cannot read a file with this line, and then gives the key to each session that starts. If it runs already, take the line out and restart it before you start or resume a session.
- **The other settings for each project:** the fields of a card, of the open ticket and of "New ticket", the values that they begin with, and where finished work goes. **For all projects together:** the text for each type, and the model of the chat.
- **Ask who runs your Jira whether you may use an API token here.** Atlassian [recommends tokens](https://developer.atlassian.com/cloud/jira/platform/basic-auth-for-rest-apis/) for simple scripts and calls by hand, and says that apps that collect them do not comply with its security requirements. This plugin collects none: the key stays in the environment of your own server and goes only to the address of your Jira, or to `api.atlassian.com` with `cloudId`.
- The key needs the rights to browse the project, and to move, edit, assign, comment and create tickets for what you want to do here. With only the first one, the board is read only: Jira refuses the rest, and the page says it.

## Rules

- The key follows no redirect, and it stands in no page, log or error.
- The program of a session, and the program that runs the terminals of This device, start without the variable of the key while this plugin is on and its file can be read. A program that runs already keeps it, and gives it to its new terminals too: restart the Pi after you name another variable. Give the plugin a variable of its own, and set it for the service only, not in the profile of your shell. It is no hard border: a program of the same user can still read the environment of the server from `/proc`.
- Nothing is written to Jira but by your press. No write is sent two times. When the answer was lost, the page says that the result is not known and reads the ticket again.
- A move goes only to a status of the column that you chose. When several ways lead there, the page asks, also when they end in the same status. When a way needs fields, do it in Jira.
- Each change carries what the page showed, a new ticket also its sprint. When somebody changed the same thing in Jira meanwhile, nothing is written, and you see the new value. Of the labels only those go that you added or removed, so one that somebody else gave stays.
- A text that you typed is one draft for all tabs of the browser, until Jira has it. While one tab sends it, the others wait. When that tab closes before the answer, they say that the result is not known. An incomplete date is not sent: only the clear button takes a due day away.
- The text of a ticket is data. The page draws no HTML of Jira. A session gets the text with marks around it that say so.
- "Rewrite" changes nothing when the title or the description changed in Jira meanwhile, and "First prompt" does not replace a first prompt in the description that changed. The window says so. A first prompt that goes out as a comment is not compared. Limit: who saves the same description in the same second as you can still lose that change.
- No session for a ticket starts by itself. One ticket has one session. It is private: a person who is not an owner sees neither its name nor its text. It works in an empty folder of its own.
- A new ticket on a sprint board goes into the sprint that the page shows. When Jira makes the ticket but does not take it into the sprint or the column, the page names the ticket and says so.

## How it reads

The server reads a board only while a page shows it: every 15 seconds what changed, and every 10 minutes all of it. Many open pages share one read. When Jira does not answer, the last board stays, marked as old, and the pause between two reads grows to 5 minutes at most. When Jira names a longer pause, the board keeps it.

## Limits

- No start and end of a sprint, no backlog, no time log, no pictures and files of a ticket, and no delete.
- A board with several active sprints shows only the first one.
- At most 2,000 tickets on a board, and the last 100 changes of a ticket.
- Subtasks and epics are no cards. An epic is a colour, a filter and a lane.
- This version was tried with the demo and with a stand-in for Jira. No real Jira was tried, neither Cloud nor Data Center.
- Confluence is not in this release.

## Credits

The idea of the board and the session for a ticket come from [pi-jira-board](https://github.com/tonycsoka/pi-jira-board). The structure of the client follows [jira-cli](https://github.com/ankitpokhrel/jira-cli). Both have the MIT license:

> Copyright (c) 2026 Tony Csoka
>
> Copyright (c) 2022 Ankit Pokhrel
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
