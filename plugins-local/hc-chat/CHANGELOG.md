## [0.8.0]

### Added

- The link in the title bar opens the page beside the coordinator when this Pi has the window of `tenant.hc-window`, and else on its own. It is marked while the page shows.
- The page opens on the chat of Commandr, the coordinator of the space `commandr` on this machine, and shows the inbox with one line while there is none. A message or a typed answer that is not sent holds the page at its terminal. The page then shows its text, offers the new Commandr, and can drop what is there.

- When the page stays at the terminal of an old Commandr, it names all that "Drop it" drops: the text in the box, a message of which nobody knows if it went in, the pictures and the typed answers. The box of a chat also shows such a message when it has another text now.

### Changed

- All tabs of the browser have the same text in the message box of a chat. "Send again" and "Drop it" are for that one message, and another text in the box stays and can be sent. A text, a picture or an open message that version 0.2.2 of the core edition left in a chat is taken over.
- The inbox alone has the address `/-/~list?app=tenant.hc-chat.chat`. The way back from a chat leads there.
- The page has the name "Commandr" in the title bar and the menus.
- The states have the colours of Herdr, with a mark also in the head of a chat: done is blue, working a yellow ring that turns, "needs you" red, idle grey.
- The page chooses its narrow form by the width of its own box, not of the window. A change of the width keeps what was typed, the place in the chat and an upload.

### Fixed

- The link in the title bar is no longer marked while the page is hidden beside a terminal.
- An agent that is done is "Done, not seen" in blue until somebody looked at it, then "Idle", as in the window of `tenant.hc-window`. An agent without the mark of a look is "Idle". Before, the chat showed the word of the agent, whether somebody had looked or not.
- Two views of one chat on one page never send the same text or answer two times.
- What you picked and typed for a question stays while another chat shows. Two views of one chat share it.
- A late answer to a message changes nothing of a text, a picture or another message that came since, in any tab of the browser. A refused message, or one of which nobody knows, stays beside a newer text, also after a reload. It can be put back into the box or dropped alone.
- A message that waits in one tab is not offered in another one as a text to send, also when a plugin offers the same text there.
- A picture on its way does not go to another message when a tab sent the text without it.
- "Send again" is off for a message that another tab sent just now.
- A picture that did not come no longer holds the page at its terminal: "Take the picture away", or an emptied box, ends it. The reason of a refused message goes with an emptied box too.
- With a full browser storage, a message takes the place of its draft there. When there is no room for that either, it does not go out, and the box says so.
- "Put it in the box" works for a message with a picture while the box shows one of which nobody knows. It never drops a picture.

## [0.7.0]

### Added

- A new Pi takes its first message from the chat, when it names its session and its process itself. `tenant.hc-start` starts such a Pi.

### Changed

- For a Pi that does not name its chat, the page says to use the terminal, and how to start the next one.
- A chat takes no text while the file of its session is gone.

## [0.6.0]

### Added

- The chat engine is a part of the plugin (`engine/`). The chats work without the Herdr app, and beside it.
- The object `timeline` gives the prompts of a session to other plugins.

### Fixed

- An engine that the system killed leaves no `hc events` behind.
- A chat that shows a guess, an old screen, a failed read or no rows no longer counts as a look at its agent, and neither does one of a session that the agent does not name any more.
- A text, a stop and an answer go only to the session, the words and the call that the owner saw, and a chat that waited for its first message takes text after a change to another session.

### Removed

- The setting `bridge`, and with it the file `tenant.hc-chat.json`. A file that is there does nothing.

## [0.5.0]

### Added

- A dark look and the light look "Torch Light", by the mode that Pi Roam shows. The head, the message box and the button to the end are glass over the thread.
- A button copies an answer.
- The inbox says how long ago each chat changed.

### Changed

- The steps between two texts of an answer are one line that unfolds. A failed and a running step always show.
- The message box has its text above and its buttons below, and floats over the end of the thread.
- The inbox has two lines for each agent in place of three.

## [0.4.0]

### Added

- A picture of a message shows small, and large after a press.
- One picture can go with a message: chosen or pasted, with a preview, and kept in the draft.

### Changed

- The inbox is read each 30 seconds in place of 10, and at once when a page opens or gets the focus again.

### Fixed

- A second picture that comes while one is on its way is named as not added.

## [0.3.0]

### Added

- Another plugin can open a chat with a text for its message box. The text goes in after the draft, and waits while the last message is not settled.
- On macOS, the core of hc is found in hc's state folder.

### Fixed

- A page that opens while a command of a closed page waits for its answer shows the chat at once.
- The link to the terminal shows only while that plugin is installed.

## [0.2.0]

### Added

- An owner writes in a chat: text with a draft for each chat, answers to questions and permission requests, and the stop of a turn.
- The title bar link shows its name in the title bar's ⋯.

### Changed

- The inbox has the title "Chats", and an answer has the typeface of Pi's own chats.

## [0.1.0]

### Added

- The Chat page: the inbox of the hc agents and the chat of each, live and read only, for owners.
