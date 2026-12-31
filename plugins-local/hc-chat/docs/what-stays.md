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

## When no agent runs in the terminal

An agent can end while its terminal runs on. Somebody can also stop it with Ctrl+Z, and bring it back with `fg`. In both cases your text stays in the message box, and nothing can go. You can change the text or copy it.

You can send the text when an agent runs in that terminal again and names its session. Not each agent does:

- A Pi names its session when it starts or opens one, if it has a chat extension: the one of `tenant.hc-start`, or the one of the Herdr app. A Pi without a chat extension does not name its session. Neither extension names an in-memory session, such as the one Pi starts with `--no-session`. After `/resume` to a saved session, the same Pi names that one.
- A Pi that comes back with `fg` does not name its session at once. The same is true after an external editor (Ctrl+G) and after a change of the TUI mode, because the terminal forgets the name when Pi stops its screen.

What brings the name back depends on the agent. A Pi names its chat again only when it keeps its session in a file.

| The agent in the terminal | Do this |
| --- | --- |
| A Pi with a session file and the extension of `tenant.hc-start` | Wait until Pi has finished, then type `/reload` in the terminal. If Pi started with the new Pi Roam extension, your next prompt in the terminal also restores the chat |
| A Pi with a session file and only the extension of the Herdr app | Wait until it has finished. Then type `/reload` in the terminal |
| Each other agent | Go on in the terminal |

Until the agent names its session, the page says in place of the box why it takes no text. While that agent waits for an answer, the page only leads you to the terminal. Give the answer there first. Your text is kept, and comes back into the box.

If you reload the page while no agent runs, the box does not show. The text is still on this device. When an agent runs there again and names its session, press **Read again**.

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
