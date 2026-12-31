# Reference of the chat

This page lists what the chat shows, in which order, and its limits: the start address, the inbox, the states, messages, pictures, pages in HTML, and the storage of the browser.

## Which chat the start address shows

The page `/?app=tenant.hc-chat.chat` shows Commandr. Commandr is the agent with the role `coordinator` in the space `commandr` of this machine. Capital letters, and an emoji at the start of the name of the space, do not count.

| The list of the agents has | The page shows |
| --- | --- |
| One Commandr | Its chat |
| None, or two | The inbox, with a line that says so. If you are already in the chat of one of the two, it stays |

The page changes by itself only while nothing of yours is in it: no cursor in a field, no text, no picture, no answer that is on its way or not known, and no message that did not go. A second chat on the page follows the same rule.

The name of the space comes from the layout that Pi Roam and Herdr share. Without a name there, the first part of the label `where` of the terminal counts, then the name of the folder of the space. On macOS, and for another machine, the page does not read the shared layout. A terminal without a folder there gives the name of the folder where it started.

## The inbox

- The page reads the list when it opens, when you close a chat, when you come back to the window, and every 30 seconds. A line says from when the list is.
- Spaces with an agent that waits come first. In a space, the order is: waiting, working, idle, then the rest. Agents of the same state keep the order of `hc`.
- Agents with a task stand below their coordinator.
- Other machines show only their coordinators.
- A terminal without an agent is not in the list.
- **Oldest waiting** goes by the time since the agent waits. For an agent that waited before the first read, it goes by the last change of its chat.
- The time at the end of a line in the rail is the last change of the chat. It is missing when it is not known.

From a width of 720 pixels, the list stands beside the chat. In a narrower window, you see one of them. The page works from a width of 320 pixels.

## The states of an agent

| The page says | Meaning |
| --- | --- |
| **Waiting** | The agent waits for an answer, a permission, or a login |
| **Working** | A turn runs |
| **Done, not seen** | The turn ended, and nobody has looked at the agent since |
| **Idle** | The turn ended, and somebody looked. Also an agent that nobody marked, and a helper: an agent that another agent started and that has no place in a space |
| **Error** | The agent reported an error |
| **Not running** | The terminal runs on, but no agent with a chat is in front. The agent ended, or somebody stopped it with Ctrl+Z |
| **Ended** | The terminal ended |
| **Unknown** | The state is not known, for example while the link is lost |

The plugin `tenant.hc-agents` has the states live. The two can differ for an agent that nobody marked, and for a helper.

## Messages

| Fact | Value |
| --- | --- |
| Longest message | 60,000 bytes |
| Longest answer to a question in your own words | 2,000 characters |
| Held messages | One for each chat |
| Turns in the live part of a chat | The last 30. The page says how many are before them |
| Rows at first, and with each older part | 60 |
| Pause of a new question or permission, so that no press meant for another card answers it | 0.6 seconds |
| Wait for the result of a command, before the page says "not known" | 2 minutes |
| Waits before the page reads a lost chat again | 1, 2, 5, then every 10 seconds |

**Delivered.** means that `hc` gave a receipt, or that the chat shows your message with a later time. The second case compares the clock of this device with the clock of the machine of the agent. If your clock is ahead, a message can stay "not known". If it is behind, an earlier message with the same text can count as the proof.

When you send the same text twice, another tab can take the first message as the proof for the second. If the second was refused, no tab then says so.

A message for a session that is over, for example after `/clear`, is refused. A session is one conversation of the program of the agent.

The name of the model beside **Send** is the one in the file of the session. The thinking level of Pi is its last change there. After a jump with `/tree`, both are still the last ones of the file.

## Pictures

| Fact | Value |
| --- | --- |
| Kinds | PNG, JPEG, WebP, and GIF |
| Largest picture | 5 MB |
| Pictures in one message that you send | One |
| Pictures that one message shows | At most three |
| Longest upload | 2 minutes for the picture itself. The wait for a place on the Pi before it has no limit |
| Kept on the Pi | 7 days. The plugin deletes older ones when the next picture comes |
| Folder | `tenant.hc-chat/images` in the data folder of the Pi. The chat also shows pictures from `data/chat-pane/images` of the Herdr home |

- A second picture during an upload is not taken. After it, a new picture takes the place of the old one.
- A picture that you take away stays in the folder until its 7 days are over.
- When you empty the box, or send the text without the picture, the page forgets a picture that did not arrive. It keeps one that you changed in **Mark up**.
- When another tab sends the text before the picture came, the picture goes to no other message.
- When another tab changed the picture while it was open in **Mark up**, your changed one waits for **Send the picture again**.
- A picture that a tool removed from the session shows as a note with its kind and its size. The tool leaves a line `[removed: picture <type>, <size> bytes, sha256 <hash>]` in its place. The same words inside another line stay text.
- The chat does not show a picture that you pasted into the terminal, or that a tool of the agent read. In a chat of another machine, a picture is a line of text.
- The chat pane of the Herdr app shows a picture from here as a line of text. The Herdr app deletes its own pictures after 7 days too.

## Pages in HTML

The chat draws a block of code in the language `html`, and an answer that is one whole HTML document. It draws small HTML such as `<details>` or `<kbd>` in the text. The scripts of a page do not run, and the page loads nothing from the network. A link works only inside the page.

A page with more than 200,000 characters or 3,000 elements stays code. So does one with more than 200 attributes on one element.

## What the browser keeps

- When the storage is full, the chat makes room. It removes what other pages of Pi Roam stored, what was used longest ago first and drafts last. When that is not enough, a new text stays in this page only.
- A message that the browser cannot keep does not go out, and the box says so. Without this rule, its draft would come back after a reload as a text that you never sent. A browser that stores nothing at all has no such draft, so there the message goes.
- The text belongs to the terminal, not to the agent. Another agent in the same terminal has it in its box.
- `hc` can give an old address to a new terminal after a restart. The page then moves the text of the old terminal under **Not sent, chat ended**. It goes by the start time of the terminals. If the clock of the machine went back, the old text stays in the box.
- A text from before version 0.9.0 has no note of its terminal until its chat shows. Until then, a new terminal with the same address can have it in the box.
- A text from version 0.2.2 comes into the new storage when you open its chat. When the box has a newer text, the old one shows above it as **Not sent**. Without room, the page tries again at each opening.
- A tab that slept through such a change shows the old chat with the box of the new one, until its link is back. A message from there is refused.
- When a machine takes the name that another one had, the texts of the other one show as those of an ended chat. That chat can go on under its new name.

## Other machines

- You can write to an agent on this machine. In the full edition, some programs also let you write to a coordinator on another machine. Pi does not.
- All programs of one user together read at most two chats of other machines at once.
- The screen of a terminal on another machine cannot be read.

## In the core edition

Only Pi has a chat. The plugins `tenant.hc-agents`, `tenant.hc-files`, `tenant.owner-tasks`, and `tenant.hc-window` can still link to a chat that does not exist. The program name that `hc` reports can also stay "Pi" for a plain shell. The page then says that there is no chat, and links to the terminal.

## Open in the browser

**Open in the browser** opens the same page on the address of servr, the web server of the tenant tools. The inbox opens `/chat` there, and a chat opens `/chat/t/<address>`. The desktop apps open it in the browser of the system. The link holds no token, and servr asks for its own sign-in.

The button is at the top right of the page, or in the head of the panel beside the terminals. It is missing in a chat in a pane of `tenant.hc-window`. The address is the value `publicOrigin` in `tenant-servr/config.json`, in the configuration folder of the computer. Without an https address there, there is no button.
