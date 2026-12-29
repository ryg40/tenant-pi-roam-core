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
- **Work in a ticket.** A press on a card opens it beside the board: change its fields, read its comments and its history, write a comment with Ctrl+Enter.
- **Make a ticket** with "New ticket" or `c`. Beside the terminals of `tenant.hc-window` the key works only while the board is what you used last.
- **Start a session** for a ticket. Its agent gets the ticket and is asked for a short summary first.
- **See others work.** A card that was moved in Jira flies to its new place and says so.

## Set up a real Jira

```jsonc
{
	"jira": {
		"way": "cloud",
		"address": "https://jira.example.com",
		"email": "ada@example.com", // or "$NAME" of a variable
		"key": "$JIRA_TOKEN" // the name of a variable of the server, never the key
	},
	"project": "DEMO", // only the boards of this project (all)
	"board": "12", // the board that opens first (the first one)
	"doneDays": 14 // how long a done ticket stays on a board without sprints
}
```

- **Jira Cloud:** an API token of the account. For a token with scopes also set `cloudId`, the id of the site.
- **Jira Data Center:** `"way": "data-center"`, `address` and `key` with a personal access token, and no `email`.
- The key needs the rights to browse the project, and to move, edit, assign, comment and create tickets for what you want to do here. With only the first one, the board is read only: Jira refuses the rest, and the page says it.

## Rules

- The key follows no redirect, and it stands in no page, log or error.
- Nothing is written to Jira but by your press. No write is sent two times. When the answer was lost, the page says that the result is not known and reads the ticket again.
- A move goes only to a status of the column that you chose. When several ways lead there, the page asks, also when they end in the same status. When a way needs fields, do it in Jira.
- Each change carries what the page showed, a new ticket also its sprint. When somebody changed the same thing in Jira meanwhile, nothing is written, and you see the new value.
- A text that you typed is one draft for all tabs of the browser, until Jira has it. While one tab sends it, the others wait. When that tab closes before the answer, they say that the result is not known. An incomplete date is not sent: only the clear button takes a due day away.
- The text of a ticket is data. The page draws no HTML of Jira. A session gets the text with marks around it that say so.
- No session starts by itself. One ticket has one session. It is private: a person who is not an owner sees neither its name nor its text. It works in an empty folder of its own.
- A new ticket on a sprint board goes into the sprint that the page shows. When Jira makes the ticket but does not take it into the sprint or the column, the page names the ticket and says so.

## How it reads

The server reads a board only while a page shows it: every 15 seconds what changed, and every 10 minutes all of it. Many open pages share one read. When Jira does not answer, the last board stays, marked as old, and the pause between two reads grows to 5 minutes at most. When Jira names a longer pause, the board keeps it.

## Limits

- No start and end of a sprint, no backlog, no time log, no pictures and files of a ticket, and no delete.
- A board with several active sprints shows only the first one.
- At most 2,000 tickets on a board, and the last 100 changes of a ticket.
- Subtasks and epics are no cards. An epic is a colour, a filter and a lane.
- Data Center is built after its documents and was not tried.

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
