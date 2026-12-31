## [Unreleased]

### Changed

- If you have `tenant.phone-desk`, update it together with this plugin. Otherwise it offers no chats to a phone client. The Android app of today does not use them: it opens the web page.

### Fixed

- A picture that a tool removed from an old session shows as a small note, such as "Picture removed (PNG, 48.2 kB)". Before, its line stood there as your words or as the output of a tool. **Copy** leaves it out.
- When an agent ends and its terminal runs on, or somebody stops the agent with Ctrl+Z, the chat says **Not running** and sends nothing. Your text stays in the box. You can send it when an agent runs there again and names its session. Before, the chat said "Unknown" and "Live", and each message was refused.
- When an agent then runs in that terminal and does not name its chat, the page says so in place of the message box, and keeps your text. The same holds after an external editor (Ctrl+G) or a change of the TUI mode in Pi. When it has finished, a Pi with the extension of `tenant.hc-start` names its chat again with your next prompt in the terminal, or at `/reload`. A Pi that has only the extension of the Herdr app does it at `/reload`, also only when it has finished. Neither extension names an in-memory session, such as the one Pi starts with `--no-session`. While an agent without a name waits for an answer, the page only leads to its terminal. Before, each message was refused.
- The page **Commandr** says that a terminal is gone only when the terminal ended. Before, it also said so when only Commandr ended.
- **Send to** offers only coordinators whose chat can take a text. Before, a Pi on another computer and a Pi that does not name its chat were in the list, and each text for them was refused.

## [0.10.0]

### Added

- The message box shows the thinking level of the session beside the model, such as `test/model · high`, when the level is known.
- **Commandr** opens its project chat in Coding when there is one live project of Commandr on this computer, without a second coordinator. Otherwise it opens the list of chats. At a handoff, scroll up to read earlier chats and use **Take it along** to move the previous coordinator's unsent text. Both use the kit's `skill.before` label, even on another computer. Without that label, as between agents without a role, the chat that gave way on this page still offers its text. Earlier steps reopen after a server restart, and a rollback removes the old rows. A draft no longer keeps you in an ended chat when the next coordinator is ready. **Take it along** also works when you resume an ended project without leaving the page.
- Another plugin can put a button beside the picture of a message and give a changed picture back, also for one over 5 MB. Without such a plugin there is no button. The first picture stays until the changed one is on the Pi, and the message waits for it. What the button says about the picture for the agent stands at the picture, not in your text, and goes only with it.
- While you work on a picture in such a plugin, its chat stays, also when its terminal ends or another agent takes over. **Take it along** now also takes the picture beside the unsent text, as text with its path, and so does "Copy" under **Not sent, chat ended**. **Take it along** waits until a changed picture is on the Pi. An ended chat with an unsent message says where to find it.
- "Send the picture again": when an upload fails, the open page keeps the picture until you send it again, take it away or choose another one. Not for a wrong kind or over 5 MB. To empty the box, or to send the text without it, drops it too, but not one that you changed.
- HTML that an agent writes shows as a drawn page in the chat, without its scripts and without the network. Only Chrome and its relatives on a computer draw it at once; elsewhere you press "Draw the page". Small HTML such as `<details>` is drawn in the text.
- Messages queued by the agent while it works appear in the chat. You can also hold a message until the turn ends, edit it or drop it. It waits for the chat to reopen or a new turn to finish. You can keep typing while it goes. If the terminal doesn’t show an empty input, or no answer comes, the message stays above the box with its own picture for you to send.
- Choose a model in the message box while Pi rests. You can type while Pi checks its models. Send waits for the result. If Pi opens its list, the chat presses Esc once and reports the refusal. It refuses waiting commands if the list stays open or Pi doesn’t confirm the change.
- The inbox and a chat have the button "Open in the browser": it opens the same one on servr's own address. It needs
  `publicOrigin` with an https address in servr's configuration; without one there is no button.
- Each waiting request of `thread` (`Request` in `own.ts`, and `request.open` of the engine) carries `item` (the item of a question's row, or `""` without a call) and `digest` (a hash of what it asks), both kept across `id` changes and restarts of the engine.
- Workers stand below their coordinator with a guide line in both the rail and the inbox (`labels["skill.coordinator"]`, falling back to `parent` for task roles), read directly from the existing `hc` list snapshot. Other machines show only their coordinators on this page.
- Waiting terminals with an open local spool question show their interactive question card directly in the inbox and can be answered in place using the thread's full checks (session, request, digest, one time only), without opening a stream per row. Typed answers whose question is gone, replaced, or whose terminal left the list stay visible with "Copy" and "Drop it".
- A component `to-coordinator`, with which another plugin sends a text to a coordinator as one message, also when no chat is on the page. It goes the way of the message box, exactly as it is. It is refused, with the reason, while the agent waits for an answer, while a message there is on its way or not known, when words of yours that are not sent stand in that chat, when the text is too long, when the terminal does not show an empty input, and when the terminal ended. A message whose answer is lost shows above the box of the chat, and nothing sends it again by itself. When you go to another page after the press, the message goes all the same.

### Changed

- Needs the `tenant.phone-desk` of the same release, when that one is installed: update both together. With an older one the phone app gets no chats. It still shows the questions of the agents, but your answers do not go out.
- The chat has a calmer look, after T3 Code:
  - Your prompts stand in a soft bubble on the right, and the answers fill the column without a frame. Long prompts and prompts of other agents start folded.
  - Steps read as one short line, such as "Changed 2 files, ran 1 command". It names the step that runs. A step that ends well no longer moves the text below, and a failed step stays visible.
  - A code block names its language and has its own copy button. Long lines wrap. You can also copy a prompt.
  - Buttons are flat. The head is one row, and a thin line marks a handoff.
  - The message box, answered questions and waiting messages have the same flat form. A question or a permission that waits keeps the look of its card. On a phone with the keyboard open, Send stays in view.
  - On a phone the buttons are larger. A tap at the end of a text no longer presses the button below it.
- With an open record, you can answer a question as soon as the terminal asks it, also when the program writes it into its session file only after the answer. The question hook of the tenantext kit writes such records. Chosen options go through the record as well, not as keys, so a moved cursor in the terminal cannot change your answer. Without an open record, options still go as keys to a program that takes keys, and that limit stays. Pi never takes keys.
- The page Commandr is light also on a dark device, as in servr. It is dark only with the Theme "Dark". A chat in a pane of `tenant.hc-window` still follows the window.
- An agent whose program has no chat in this edition links to its terminal, and `HcInbox` leaves it out. In the full edition each agent keeps its link.
- A new piece of an answer draws its own row again, not each row of the chat, and no longer re-renders the thread head, waiting card, or composer. A long chat opens with its newest rows and does not ask for older ones at once, and rows off the screen are not laid out (not in Safari).
- The chat engine reads a local session file that the agent names directly in Node and wakes on file changes, with a fallback poll when a watcher fails or misses an event, instead of starting Python each second. A file that it only guesses, or that is not at the reported path, is looked for again at each read. A named file is looked for again once a minute, so a moved profile folder or a second file with the same session shows as before.
- The server thread indexes rows by key and builds snapshots in one pass instead of scanning and splicing per line.
- The inbox list (`HcList`, served beside unchanged `HcInbox` for plugins that read it, such as `todos`) sends only changed entries and re-renders only changed rail rows and inbox cards; typing in the composer reads only this chat's stored values when no writes are queued and no longer re-renders `FootBody` or `SettleSends` on every keystroke.
- The page UI matches servr's Commandr (`/chat`): collapsible space rail (folding to a compact icon rail on desktop and opening as a modal drawer on narrow widths, keeping fold, filter, open groups, and scroll across route changes), filter box with live filtered group counts, `Oldest waiting` link ordered by wait start time with waiting count badge, 30-second visible clock for refresh and row ages, space blocks ordered by blocked, working, idle, then the rest in present bridge list order, coordinator-worker indentation, inline inbox question cards and waiting fallback banners, servr state icons and badges, keyboard focus restoration on answer, "Open thread", and Back. Torch Light in light mode and Statue Dark (quiet rail palette) in dark mode follow Pi Roam's color scheme. All existing engine, draft, send-once, upload, permission, `to-box`, `offer`, `timeline`, and `hc-window` pane contracts stay unchanged.
- What you pick and type for a question of an agent stays after a reload, on this device. An answer that was on its way at the reload shows as not known, and the card does not send it a second time. When another tab changed the answer just before you press, nothing goes: the card shows the new answer, and you press again.

### Fixed

- You can send a picture also after you signed out in another browser.
- A line of dashes in an unfinished terminal draft no longer lets a held message or model change submit it.
- After a handoff, **Take it along** also offers held and refused messages, including their picture links.
- Pasted messages appear without the program’s tags and can clear **Not known**. Queued pictures without text no longer leave empty bubbles.
- The page finds Commandr also when nobody named its space (then the folder of the space gives the name, or the start folder of the terminal when the space has none), and when the name has capital letters or an emoji at its start. The inbox shows the agents of such a space under that name, not under "Other".
- A chat at its end shows each new text: also one that comes right after the page's own scroll, when a row above gets smaller, when the oldest turn leaves as a new one comes (from 30 turns on), and when a card takes the place of the message box. Only the reader stops it, with a move up or by opening a step.
- An unfolded step that grew while its text was on the way shows the newest text.
- A reader who scrolls on while older messages are on their way stays at the same message when they come.
- A chat that another view or page covered stays where the reader was, and no longer jumps to its end.
- When the process or its folder changes while the engine looks for the file of an agent that names no session, the engine throws the waiting guess away and looks again.
- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.
- "Put it in the chat" works on a page that shows no agent of hc, such as "Useful prompts". Before, it said that no agent ran in the terminal, although one did.
- `to-box` takes an `address`: the text then goes only into the box of that agent's chat, never into another one that was used last.

## [0.9.0]

### Added

- The inbox has the part "Not sent, chat ended": each text that was not sent, or is not known as sent, of a chat whose terminal ended, with "Copy" and "Drop it". Nothing goes by itself.
- A component `to-box`, with which another plugin puts a text into the message box of the chat that shows, or that the person used last on the page. A chat in a folded page or behind another view does not count as one that shows. The words in the box stay and nothing is sent. The text goes only to the terminal that the chat showed, never to a new one with its address, and a refusal says why.

### Changed

- A draft and the open messages belong to their terminal, not only to its address. When a new core of hc gives the address to another terminal, they go to that part of the inbox, and the box of the new chat is empty.

### Fixed

- "Not sent. The browser has no room" goes when another tab sent or emptied that text.
- While the agent waits for an answer, a picture on its way without a text can be taken away.
- A text of another chat that found no room is tried again, with room from page slots, at the next write.
- A damaged record in the browser storage no longer shows as a message that cannot be dropped.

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
