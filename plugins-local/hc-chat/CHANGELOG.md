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
