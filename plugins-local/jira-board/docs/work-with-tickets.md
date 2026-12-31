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

- When you change a field that somebody changed in Jira first, the page writes nothing. It keeps your change and shows the value of Jira beside it. Labels are different: the page sends only what you added or removed.
- Below the fields that you can change, the ticket shows [more fields of Jira](reference.md#the-fields-of-an-open-ticket), such as its sprints.
- To remove a due date, press **Clear due date**. The page does not send a date that is not complete.

### Change a field of your administrator

1. Switch the field on under **In the ticket** in the settings of the project. You do this once.
2. Open the ticket, and press the value of the field. For a long text, press the pencil below it.
3. Choose or type the new value. The page saves a choice at once, and several choices when you close the list. Escape also closes the list and saves. To undo a choice, untick it before you close the list. To save what you typed, press the check mark.

You change the epic of a ticket in the same way, without a setting. The list has the epics of the board.

To empty a field, choose **None** or **Nobody**, take out all choices, or delete the text. A date has a button for this beside it. A field that Jira requires cannot be empty.

If somebody changed the field in Jira first, the page keeps your change and shows the value of Jira beside it. To write over that value, press **Save anyway**. To keep the value of Jira, press **Discard** at a choice or a date that you cleared, or the cross at a typed value.

You write a long text in Markdown, as in **New ticket**. Some texts have more than Markdown can hold, such as a table, a mention, or a picture. The ticket then says **You can change this text only in Jira**, with a link to it. If that happens while you type, or if you lose the right to change the field, the ticket shows your draft below the value of Jira. You can copy it or discard it. If the whole field goes away, for example because the settings switch it off, its name and your draft stay in the ticket until you discard the draft. The reference lists [what you can change here](reference.md#what-you-can-change).

### Write a comment

1. Type the comment into the field at the foot of the ticket.
2. Press Ctrl+Enter or **Comment**.

A service project of Jira Service Management has customers. There, the button is called **Internal note**, and Ctrl+Enter sends an internal note too. Only your team reads it. The list shows **Internal note** or **Reply to customer** at each comment. When Jira does not say who reads a comment, the list says so.

Jira Cloud may refuse an internal note on a ticket that no customer made. Then nothing is sent, and your text stays in the field. Write the note in Jira.

### Answer a customer

You can do this only in a service project. If the board cannot read the type of the project, the button **Reply to customer** does not show.

1. Type your answer into the field for a comment.
2. Press **Reply to customer**.

If Jira refuses the reply, your text comes back into the field. Press **Reply to customer** to send it again. Ctrl+Enter sends it as an internal note.

If the page says that no reply to the customer was sent, open the ticket in Jira and look at who can read your comment. Then answer the customer again, here or in Jira.

If the page warns that the customer can read your internal note, press the link in the warning. Then delete the comment in Jira. The board cannot take it back.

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
