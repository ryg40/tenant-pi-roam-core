# Work with tickets

Read the board, move cards, find tickets, change them, and make new ones. To let a model do a part of it, read [Ask a model about tickets](ask-a-model.md).

## Read the board

These signs tell you where work waits:

- The head of a column shows how many cards it has, and its limit when Jira has one.
- The line at the top compares the time of the sprint with the work that is done. On a board without a sprint, it shows the work in each column.
- The short lines at the lower edge of a card are days, 10 at most. They count since the ticket last changed between "to do", "in progress", and "done". If Jira does not give that day, they count since the last change of the ticket. A done card has none.
- When somebody moves a card in Jira, it moves here too and says **Moved in Jira**.

## Move a card

1. Drag the card to its new place. A column fades when Jira does not let the card go there.
2. If the page shows several transitions, choose one. A transition is a step that Jira allows from one status to another.

When Jira refuses the move, the card goes back and shows the reason. When the transition needs a field, the page names the field. Make that move in Jira.

### With the keyboard

| Key | What it does |
| --- | --- |
| Arrow keys | Go from card to card |
| Enter | Opens the ticket |
| Space | Takes the card. The arrow keys then carry it, and Space drops it |
| Escape | Brings a card that you carry back to its place |
| `m` | Opens the menu of the card, which also has **Open in Jira** |

### On a phone

One column fills the screen. Swipe to see the next one.

1. Press a card and hold it until it comes loose.
2. Drag it onto the name of another column, and wait until that column opens.
3. Drop the card.

## Find cards

There are three ways to find cards:

- To search, press `/` and type a part of the ticket key, the title, or a label.
- To filter, choose a person, an epic, or a type.
- To group the cards, choose **Epic** or **Person** under **Lanes**.

The browser remembers your choice for each board.

## Change a ticket

Press a card. The ticket opens beside the board. There you change its fields, and read its comments and its history.

- When you change a field that somebody changed in Jira first, the page writes nothing and shows you the new value. Labels are different: the page sends only what you added or removed.
- To remove a due date, press **Clear due date**. The page does not send a date that is not complete.

### Write a comment

Warning: The board sends each comment without the mark "internal". In a project of Jira Service Management, your customers can probably read it. If they must not, write the comment in Jira.

1. Type the comment into the field under **Comments**.
2. Press Ctrl+Enter or **Comment**.

## Make a ticket

1. Press **New ticket** or the key `c`.
2. Check the project in the head of the window. The ticket goes there.
3. Fill in the form, and press **Create ticket**.

On a board with sprints, the ticket goes into the sprint that the page shows. Sometimes Jira makes the ticket but does not put it into the sprint or the column. The page then names the ticket and says what is missing. Move that ticket in Jira, and do not make a second one.

In the window of `tenant.hc-window`, a terminal can stand beside the board. There the key `c` works only while the board is what you used last.

## Continue a text later

The browser keeps what you typed until Jira has it, and shows it in all its tabs. While one tab sends the text, the others wait. If that tab closes before the answer comes, the others say that the result is not known. Look at the ticket before you send the text again.

## See what the board saves

Press the gear in the head of the board, then **Savings**. The page estimates what your steps in Jira would have cost with an AI assistant.
