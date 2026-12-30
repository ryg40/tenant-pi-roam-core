# What stays after a reload, an end, or a handoff

This page explains where the text that you wrote goes when the page, the terminal, or the agent changes. Nothing here sends a text by itself, except a message that you held for the end of a turn.

## Where your text is

The browser keeps your text on this device, for each chat. All its tabs show the same text. Another device or another browser does not have it.

When you write in two tabs of one chat at the same time, the last key counts.

## After a reload

| What | After a reload |
| --- | --- |
| The text in the box, and a picture that shows beside it | Both are there |
| A message that waits for the end of the turn | It waits on |
| A message that was refused, or of which nobody knows | It shows with its buttons |
| What you chose and typed for a question | It is there |
| An answer that was on its way | It shows as not known, and the card does not send it again |
| A picture on its way to the Pi | It is lost. The box says so |
| A picture that did not reach the Pi | It is lost |
| A change in a tool such as **Mark up** that is not on the Pi yet | The change is lost. The picture before it stays if it was on the Pi |

When the storage of the browser is full, or the browser refuses it, a new text is only in this page. A reload loses it, unless a later change found room to store it.

## After the terminal ended

[The inbox](read-and-answer.md#find-the-chat) shows the text under **Not sent, chat ended**, its last part. That part has each draft, and each message that did not go or may not have gone. It says for which agent the text was.

Warning: **Drop it** deletes the text, and its picture too.

- **Copy** takes the text, with a line for its picture. If the browser refuses the copy, the text is selected. Copy it with the keys.
- **Drop it** removes this one text.

The text stays on this device until you drop it. If the machine of the agent never comes back, or gets another name, no page shows the text.

## At a handoff

At a handoff, another coordinator takes over a project. A coordinator is the agent that leads the project. The kit [tenant-pi](https://github.com/ryg40/tenant-pi-core) does handoffs, and it writes the names of the earlier coordinators to the new terminal.

In Coding, the chat of the new coordinator opens by itself. It does not open while one of these holds you in the old chat:

- The cursor is in a field.
- An answer is on its way.
- You left a text, a picture, or a typed answer there.

A line then names the new coordinator, and **Open the new chat** leads there. When the old terminal ends, the new chat opens all the same. It still waits for an answer that is not settled, and for a picture that is open in a tool or did not reach the Pi after its change.

### Take your text along

The new chat shows the text that the coordinator before it did not get: your held and refused messages, then your draft. Press **Take it along** to move all of it into the box. Nothing is sent. The button works when the new chat is live and takes text.

- A picture comes as text: its note, and a line `[image: <path>]`. You can change both.
- While a changed picture is on its way, the button waits.
- A picture on its way, an answer, and a message that may have gone stay with the old chat.

The offer is still there after a reload. When you choose another project, that project always opens.

### Without the kit

The page offers **Take it along** also when no kit names the agent before. This happens when you press **Resume**, when a handoff is taken back, and when another agent takes over a project without roles. This offer lasts only until you leave the page or reload it.

The agent before can still run. When two agents before this one have text of yours, each has its own offer.

The text is not lost without the offer. It is in the chat of its agent while that agent runs, and then under **Not sent, chat ended**.

## On the page Commandr

The page Commandr follows the agent Commandr to a new terminal, but only while nothing of yours is in the old chat. When it stays, it offers **Open the new Commandr**. If Commandr left the terminal, the page also shows what you wrote there. Nothing of it moves to the new chat.

Warning: **Drop it** in that line deletes everything that you left in the old chat: the texts, the pictures, and the typed answers.

## Read the chats before a handoff

Scroll up, or press **Show earlier messages**. A line says who handed over to whom, and when. Above it are the messages of the earlier chat. You can only read them: the box, **Stop**, and the answers belong to the chat of now.

You can read up to 20 earlier chats, on the computer where the Pi runs. In a chat of another computer, only the line of the handoff shows. A line also says when an earlier chat has no file any more. If the read takes too long, press **Show earlier messages** again. When a handoff is taken back, its earlier chats go away.
