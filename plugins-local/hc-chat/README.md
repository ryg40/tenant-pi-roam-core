# Chat of hc

An inbox of the agents in the terminals of `hc` (herdr-core), and the chat of each one, live. It carries the daily use of the page `/chat` of servr: an owner reads a chat, sends text, answers a question, and stops a turn. You can send at once or hold a message until the turn ends. Only an owner of the Pi can read it or write in it. The title bar link "Commandr" opens the local Commandr in Coding (`/-/~hc/commandr?app=pi.coding.app`) when this Pi has Coding and `tenant.hc-window`, else the page below.

## In Coding

The component `project-chat` shows a single chat without the inbox. An agent with no chat opens in its terminal when the terminal plugin is on, but not while the page still offers a text of an agent before it. A read-only chat or a lost connection stays here.

At a handoff, the new coordinator's chat opens unless a field has focus, an answer is on its way, or you have work left in the chat. Then a line names the new coordinator and offers **Open the new chat**. Once the old terminal ends, the new chat opens unless an answer is still unsettled, or a picture is still open in a tool or did not reach the Pi after its change. Choosing another project always opens that project.

When the new coordinator’s `skill.before` label names the previous coordinator, the chat shows the previous coordinator’s held and refused messages in order, then the draft. **Take it along** moves them into the box without sending them. It works only in a live chat that takes text. A picture goes with its message or draft as text: its note, if it has one, and its `[image: <path>]` line. In the box you can change both. While a changed picture ("A tool for the picture") is on its way or did not come, the button waits. Uploads, answers and messages that may have gone through stay with the old chat.

The offer survives a reload. The page also offers the text of the agent whose chat it showed before, with or without a handoff label: after **Resume**, after a rollback, and when another agent takes over a project without roles. That agent can still be running. Without a label that names it, its offer lasts only until you leave or reload. When this agent and the one that the label names both have unsent text, each has its own offer. The text itself stays: in the chat of an agent that runs, else in the list of chats under **Not sent, chat ended**.

## Addresses

| Page | Address |
| --- | --- |
| Commandr, or the inbox while there is none | `/?app=tenant.hc-chat.chat` |
| Inbox | `/-/~list?app=tenant.hc-chat.chat` |
| Chat of the terminal `t7` | `/-/t7?app=tenant.hc-chat.chat` |
| Chat of `t7` on the machine `laptop` | `/-/laptop/t7?app=tenant.hc-chat.chat` |

**Commandr** is the agent in a terminal of this machine with the role `coordinator` in the space `commandr`. Capital letters and an emoji at the start of the name do not count. The page finds it in the inbox list and keeps the start address.

- It shows one thread or the inbox, decided by the first good list (until then: an open thread arrived from stays mounted, also with a line if the first list fails, else "Reading the agents…", or the inbox if the first list fails). With no Commandr or two (unless already on one of them), it shows the inbox with one line that says so.
- It changes by itself only when nothing of yours is in it: no field inside this page has the focus, no answer sent from here is on its way or has an unclosed failure notice, and for a thread no text, picture, unsettled message or kept typed answer for it. Words kept for other terminals stay in "Kept answers" and hold nothing. A second chat on the page follows the same rule.
- When it stays although Commandr is elsewhere, one line above the page offers **Open the new Commandr**. For a thread that Commandr left, it also shows the box text, pictures and typed answers (each with its question, status and **Drop it**), and drops them only when you press **Drop it**. Nothing is moved; messages survive a reload, typed answers do not.
- The space name comes from the shared layout, else from the first part of the label `where`, else it is the name of the space's folder in the shared layout. Only a terminal whose space has no folder there (on macOS, where the shared layout is not read, or on another machine) gives the name of the folder where it started.

Another plugin reads the prompts of a session from the object `timeline` (`HcTimeline` in `own.ts`), by its own copy of the contract, as `tenant.hc-files` does. It is for owners only too.

Another plugin makes the link with `homePath(address.split("/"), plugin("tenant.hc-chat").app("chat"))` and `useLinkHref()`. `address` is the address of the terminal as hc gives it.

To open a chat with a text in its message box, the plugin first adds the text to the page slot `offer` of that address. The slot is not stored, so the chat must open in the same page:

```ts
const Offer = plugin("tenant.hc-chat").pageSlot<readonly string[]>("offer", { initial: [] });
slotOf(host, Offer, address).set((before) => [...before, text]);
navigate(path);
```

The text goes into the box after a draft that is there, as a paragraph of its own. It is not added when the draft is that text or ends with it as a paragraph. While the last message is on its way or "not known", the box does not change: the chat says that a text waits, and adds it when the message is settled. A waiting text that the message had already, as a whole or as its last paragraph, is dropped at once: that message has it, also when another tab sent it. Nothing is sent. The text goes into the box only once the page has the first word on the terminal: a reload before that loses it.

To put a text into the box from a place beside the chats, and to know at once what came of it, the plugin draws its own button inside the component `to-box` of this one, by its own copy of the contract in `box-contract.ts`:

```tsx
const ToBox = plugin("tenant.hc-chat").component<{ readonly address?: string; readonly children: (box: BoxOfChat | undefined) => ReactNode }>("to-box");
<ToBox>{(box) => box && <button onClick={() => box.put(text, ({ isIn, words }) => …)}>Put it in {box.chat}</button>}</ToBox>
```

- **Which chat:** with `address`, only that of this agent; when it was not open on this page, the text is refused. Without `address`, the one that the person sees on this page. A chat in a folded page, or behind another view, does not count. Of several, the one that the person used last: a press in it, the focus, or its opening. When none shows, the one that was used last on this page. `box.chat` is its name. A reload forgets it.
- **What it does:** the text goes below the words in the box, as a paragraph of its own, and not a second time when it is the last one there. All tabs of the browser show it. Nothing is sent.
- **What it refuses:** while a message is on its way or "not known", while the agent waits for an answer, when the chat takes no text or cannot be read, when its terminal ended or has no start time, and when the browser has no room. Then the text goes nowhere, and `words` says why.
- **Only to the terminal that the chat showed:** the box notes that terminal with the text. Another terminal that has the address now gets nothing.
- **A chat that is not on the page:** the page first asks hc for the agents and then for the terminals, so the answer can come some seconds later. The text goes in only when the same terminal is there with an agent that does not wait. hc does not say whether the agent takes text: a chat that took none, was not read or had ended as it showed is refused.
- **Keep the button on the page until the answer comes.** When it goes before, for example because the person goes to the chat, the text can stay out, and nobody says so.
- **`words` tells what happened,** not how the box is now: the person can send or change the text later.

In the inbox and the rail, an agent links to its chat. When the edition has no chat for its program (`offersChat` in `harnesses.ts`), it links to its terminal, it is not taken as Commandr, and `HcInbox` leaves it out.

The chat links to the page of the plugin `tenant.hc-terminal`. `useTerminalPath` in `route.ts` is the only place that knows the form of that address. Without that plugin, there is no link.

## Open in the browser

**The button with the globe, "Open in the browser", opens the same page on servr's own address.** It is at the top right
of the page, and in the head of the panel when the page shows beside the terminals. It is a plain link, so the desktop
apps give it to the browser of the system. The link has no token and no session of Pi: servr asks for its own sign-in.

The inbox opens `/chat`, and a chat `/chat/t/<address>`. A chat in a pane of `tenant.hc-window` has no such button.

The address is `publicOrigin` in servr's configuration (`tenant-servr/config.json` in the configuration folder) of the
computer of the Pi. Only this one value leaves the file. Without one, or when it is not an https origin, there
is no button.

`pop-out.tsx`, `pop-out.module.css` and `servr-address.ts` are the same files in `servr`, `artifacts`, `configuratr`,
`memory` and `hc-chat`: change all of them together. No test compares them.

## What it needs

`hc` and `python3` on the `PATH` of the Pi. It needs no Herdr home, no file of the Herdr app and no window of it. It has no settings: an earlier version read the path of a bridge from `tenant.hc-chat.json`, and that file does nothing now.

A Pi agent names its session itself, with the record `desktop-chat` on its terminal, and puts each question into the folder of the requests. The engine only reads both. An extension of Pi writes them: the one that `tenant.hc-start` gives to each Pi that it starts, or the one of a fork of Herdr (`pi-session.js`). Only the first one also writes the record `pi-process`, with the session and the process number of the Pi: the first message needs it (below, "Limits"). For a Pi agent that started without one, for example by hand, the chat is a guess that takes no text, and a question is answered in the terminal. The page says so in the place of the message box, with what to do.

Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the engine gets the socket `<state>/herdr-core/<session>/<session>.sock` as `HC_SOCKET`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. A `socket` in hc's `config.toml` is not read then. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## The chat engine

`engine/` reads the chats and types for the owner. `bridge.ts` starts it as a child program with the Node of the Pi: `list` for the inbox, `terminals` for the terminals that ended, `screen` for the text of a screen, `history` for a handoff, and one `stream` for each open chat.

It comes from the chat bridge (`mods-local/chat-pane/`) of [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), and is changed. Its license is Apache-2.0, not that of this repository: [engine/LICENSE](engine/LICENSE). Some rules of its text come from other projects; the files name them. It is a copy of its own: a change there does not come here by itself. It leaves out what only the pane of Herdr, the phone or servr need: the command `question.answer`, the lookup of a session that a skill saved for a pane, line numbers, and fields that no page shows.

### Beside the Herdr app

Both can run at the same time, for the same chat. So the engine keeps these places of the Herdr app, with the same names and forms. It makes them itself when they are not there.

| Place below the home folder of the user | For |
| --- | --- |
| `.local/state/herdr-app/chat-requests/`, or `$HERDR_CHAT_REQUESTS_DIR` | The questions of the agents, their answers and receipts. The first answer file counts, and a second one is refused. |
| `.local/state/herdr-app-claims/question-claims/` | One file for each question that is answered by keys or through the hook of the tenantext kit. Who makes it answers. |
| `.local/state/herdr-app-claims/remote-streams/` | Two slots for the chats of other machines, for all programs of the user. |

Text goes in with `hc send`. By default hc waits only until 60 seconds after the last key in an unfinished input. If you press Send with text still in the terminal, both texts can go together. Check the terminal first.

Do not rename these places while one of the two still runs from an older version.

### The lines of the engine

`list`, `terminals` and `screen` print one JSON document, `stream` and `history` one JSON object for each line. An error is `{ type: "error", code, text }`.

| Line of `stream` | Fields |
| --- | --- |
| `hello` | `v`, `agent`, `can_send`, `read_only_reason`, `created_ms` (the start of the terminal). It comes again when one of them changes, also for another session. |
| `session.snapshot` | `session`, `state`, `kind`, `confirmed`, `model`, `level` (the thinking level, `null` when the file names none), `turns_total`, `turns_sent`, `has_parent` (at least one earlier chat in `skill.before`); the items of the last 30 turns follow, then `session.ready`. An older turn gets no items any more |
| `session.changed` | `session`; a new snapshot follows |
| `session.model` | `model` and `level`, when the session file names a different model or thinking level after the snapshot |
| `session.state` | `state`, `kind`, `msg`, `core_turn`, `confirmed`, `has_parent`. It comes when one of them changes. `state` is `done` until somebody looked at the last turn (the label `herdr.seen`), then `idle`; `list` and `session.snapshot` have the same. `confirmed`: the agent that runs names this session now. It is false between two sessions, and while an agent without a record runs: the rows of the last session stay then, and the chat is no look at the agent for `tenant.hc-agents` |
| `turn.start`, `turn.end` | `turn`, `at`; `user` with `text`, `from`, `hc_from`, or `notice`; at the end `reason` |
| `message`, `thinking` | `turn`, `item`, `text`, `at` |
| `tool.start`, `tool.end` | `turn`, `item`; `tool`, `header`, `arg`, `at`; then `status`, `output`, `truncated` |
| `question.open`, `question.answered`, `item.removed` | `turn`, `item`; `questions`; then `state`, `answers` |
| `request.open` | `id`, `item` (the item of the question in the chat, or `""` without a call), `digest` (a hash of what it asks, for a question also of its call), `kind`, `summary`, `method`, `respond`, and `questions`, or `tool`, `arg`, `arg_truncated` |
| `request.closed` | `id` |
| `command.result` | `id`, `result` (`accepted`, `refused`, `unconfirmed`), `reason` |
| `exit` | `reason` |

`stream` takes one JSON object for each line on its standard input: `prompt.send` with `text` (optional `when`: `idle` for a held message, `model` for a model change with an empty terminal input), `turn.stop`, or `request.respond` with `request_id`, `digest`, `decision` and `answers`, each with an `id` and the `session` that the owner saw.

### Earlier coordinators

Scroll up or press **Show earlier messages** to see who handed over to whom and when. Above each handoff are the earlier messages, read only, 60 rows at a time. The box, Stop and answers always belong to the current chat.

At handoff the kit writes up to 20 predecessors to the new terminal's `skill.before` label. Until the label arrives, only the current chat shows. You don't need to reload. Only when you reach a handoff does `history` read that session, with the same file checks as the live chat. A missing record or file leaves a notice. If the read times out, press **Show earlier messages** again. You can still open an earlier step after the server restarts. If the handoff is rolled back, its history disappears. On another computer only the handoff line shows.

## What it shows

- **Width:** from `45rem` (`720px`) of its own box, the page shows servr's collapsible space rail beside the inbox stage or thread. In a narrower box it shows one of the two: the inbox stage has a menu button that opens the rail as a modal drawer, and the thread has a back button to the inbox. CSS container queries decide it, so a change of the width keeps the typed text, the place in the chat and an upload. It fits from 320 px.
- **The same chat two times on one page,** as in a view of `tenant.hc-window` and in its panel: both have the same draft, picture, offered text and state of the last message and answer. They share the picks and the typed answer for a question too. Each has its own place in the chat. A message or an answer that one sends, the other does not send again.
- **Inbox:** local agents by space, with task workers grouped and indented below their coordinator (from `labels["skill.coordinator"]`, falling back to `parent` for task roles), and on other machines only their coordinators. A space with a blocked agent comes first; inside each block states sort blocked, working, idle, then the rest, breaking ties by the present bridge list order. `Oldest waiting` goes to the agent that has waited longest (for one already waiting at the first read, its last change time; unknown times sort last). The list is read once when a page opens, when its open chat closes, once when its window returns to focus, and else each 30 seconds while a page shows it; `HcList` sends only entries that changed, while `HcInbox` keeps its shape for plugins that read it by contract copy (such as `tenant.todos`). In the core edition it leaves out the agents whose program has no chat there. Local waiting terminals with an open spool question show their question card inline in the inbox and answer it on demand through the terminal's live stream with the thread's own checks (session, request, digest, one time only), without holding a stream open per row. A typed answer whose question is gone, replaced, or whose terminal left the list stays visible with "Copy" and "Drop it" until the owner drops it (lost on reload); once an answer is accepted, any typed text replaced by an option is gone too. It says from when the list is. `tenant.hc-agents` has the live status. An agent that ended its work is "Done, not seen" until somebody looked at it, then "Idle", as in `tenant.hc-window` and `tenant.hc-agents`. An agent without the label `herdr.seen` is "Idle" here, where those two go by what they saw before. A sub-agent without a pane of its own is always "Idle" here, and there only while its parent runs. Terminals without an agent are not in the list. Each line ends with how long ago the chat changed, when the engine knows it (`updated_at`), with at most 1 second waited for those times.
- **Not sent, chat ended:** the last part of the inbox, only while there is such a text. It has each draft and each message that was not sent, or is not known as sent, of a chat whose terminal ended, with the agent, its space and its address as far as they are known. "Copy" takes the text, with the note and the `[image: <path>]` line of its picture. Until a changed picture is on the Pi, that is the one before the change. When the browser refuses its clipboard, the text is selected for the keys. "Drop it" removes this one text, and a picture with it. Nothing goes by itself. Only hc says that a terminal ended, and only of a text that was there before the page asked, which it does with each new list. A machine that gives no terminal at all proves nothing: it can be out of reach or have another name (`ended.ts`).
- **Head:** who the agent is, its state and its connection status (`Live`, `Connecting`, or `Disconnected`). The model stands beside Send in the message box, with the thinking level of the session, such as `test/model · high`. For Pi, it is the last level change in the session file. For other chats, it is the level of the newest answer of the model, if that answer names one. Without a level, the model stands alone. After a jump to an earlier point of the same Pi session (`/tree`), the model and the level are the last ones of the file, as the messages are. The head has the mark `data-hc-thread-head`, so that a page around the chat can hide it, as `tenant.hc-window` does in a view; such a page also sets `--head-size` of the element with `data-hc-thread` to 0. No question and no warning is in it.
- **Look:** servr's Commandr (`/chat`) palettes through `light-dark()`: Torch Light and Statue Dark (with the quiet rail softening), with no switch of its own. The page Commandr is light also on a dark device, and dark only with the Theme "Dark". A chat in a pane of `tenant.hc-window` follows the window, which is dark on a dark device. `light-page.module.css` gives the light values to the controls of Pi on the page, also without `tenant.torch-light`. The form of the chat follows [T3 Code](https://github.com/pingdotgg/t3code): `look.module.css` holds its measures (type, distances, radius), the flat buttons and the state tags. The card of a question or a permission that waits keeps servr's look (`request-card.module.css`). Only the measures come from there, no code. The bar of Pi Roam above the page keeps its own colors. Update the colors from `packages/servr/server/web/theme.css` when servr changes.
- **Chat:** your prompts stand on the right, and the answers fill the column in Markdown. A long prompt and each prompt of another agent start folded; press them to read the rest. The time, "Copy" and the link to the terminal stand below a message: with a mouse they show when you point at it or reach it with the keyboard, on a touch screen always. A code block names its language and has its own copy button. The newest message is at the end. The view follows the end while the reader is there, and else stays in place. The page gets the last 60 rows first, and older ones when the reader scrolls up.
- **Steps:** the tool calls and thoughts between two texts fold into one line that says what the agent did, such as "Changed 2 files, ran 1 command · 44s". The time is there only when the chat has both times. While the agent works, the line names the step that runs. A failed step stays visible below it. Press the line to see each step, and a step to see its text. A step alone has no such line: its own line shows the time. A question is never in one (`steps.ts`).
- **Pages of HTML:** a finished `html` block, or an answer that is one HTML document, shows as a drawn page, with its code, copy and a larger view. Chrome and its relatives on a computer draw it at once. Every other browser, and every phone and tablet, shows the code first, with the button "Draw the page": there a page can hold up the whole chat. The scripts of the page do not run, and it loads nothing from the network. A link works only when it goes to a place in the same page. A page over 200,000 characters or 3,000 elements, or with more than 200 attributes on one element, shows as code. Small HTML, such as `<details>` or `<kbd>`, is drawn in the text.
- **Pictures:** a message that ends with lines `[image: <path>]` shows each picture small, and large after a press. At most 3 show, as in Herdr; other such lines stay text. This is how the chat pane of Herdr sends a picture; the engine gives the lines as text and no bytes. The plugin reads the file itself, for owners only: from the folder `data/chat-pane/images` of the Herdr home or from its own one, a PNG, JPEG, WebP or GIF by its first bytes, at most 5 MB.
- **Message box:** the text, and below it the picture button, the model, Stop and Send; the program and its terminal stand under the box. When the window is low, as above the keyboard of a phone, notices and questions scroll and Send stays in view. Enter sends, Shift+Enter adds a line. On a touch screen Enter adds a line and the button sends. The text is kept for each chat on this device. All tabs of the browser have the same one: what you type in one tab shows in the others.
- **While the agent works,** Enter and the send button still send at once. A message the program queues during a turn appears in the chat when the program records it, before its reply. **Send after this turn** holds one message above the box. **Edit** returns it to the box; **Drop it** removes it. When the agent rests, the chat sends it once, even with two tabs open, only if the terminal shows an empty input. A dim suggestion after the `❯` prompt looks like typed text too. If the input looks occupied or the screen can’t be read, the message stays above the box as **Not sent**. Check the terminal, then put the message back in the box to send it yourself. You can keep writing while it goes. If a new turn starts before the agent takes the message, it waits for that turn too. Close every view of the chat and it waits until you reopen it in this browser. It survives a reload and never goes to another session by itself. This choice needs Web Locks (a secure browser connection or localhost).
- **Change model:** when Pi rests and its terminal input is empty, choose a model beside Send. The choices come from `tenant.hc-start` for this program and machine. The chat skips patterns and thinking levels, sends `/model <name>` and shows only the model the session file names. You can type while Pi checks the name. Send waits for the result. If Pi opens its model list instead, the chat presses Esc once and reports the refusal. If the list stays open or Pi gives no confirmation in about 16 seconds, the chat refuses the commands already waiting. Check the terminal before sending again. Other programs keep a label because a model change can open a confirmation dialog or change the account default.
- **A message that is not settled:** a press takes the message out of the draft into a record of its own, one for each send. Its answer changes only this record, never a text that you typed since, in any tab. One that went in is gone. A refused one stays in the box that sent it, and you can change it and send it again. When the box has another text, or in another tab, it shows above the box with its text and picture: "Put it in the box" adds it after your text, "Drop it" drops it alone. One of which nobody knows shows in the same way, with "Send again" and "Drop it". You can write and send another message meanwhile, but not the same text. All of it is there after a reload (`chat-store.ts`).
- **A picture beside the text:** the button chooses one, and a paste of a picture without text adds it. Its bytes go to the Pi at once, into `tenant.hc-chat/images` of the data folder of the Pi. It shows above the box and can be taken away. One press sends the text with a last line `[image: <path>]`, and the agent opens the file itself. The picture is a part of the draft: it stays after a refused or unknown send, and also after a reload. The message waits until the picture is on the Pi and shows, also when you leave the chat and come back. A reload ends the upload, and the box then says so until you press "Take the picture away" or empty the box. Its bytes may take 2 minutes; the wait for a place on the Pi before them has no limit. It can be taken away before. When the upload fails, the page keeps the file until it closes, and "Send the picture again" sends the same one. A picture of a wrong kind or over 5 MB gets no such button. To empty the box, or to send the text without the picture, drops the file. A new picture takes the place of the one that is there only when it is on the Pi. A second picture during an upload is not taken, and the box says so. When another tab sends the text before the picture came, the picture goes to no other message, and the box says that it was not added.
- **A tool for the picture:** another plugin can fill the place beside the picture (`PictureTool` in `picture-tool.ts`), such as with an editor. It gets the file at once, also while the picture is on its way or when it is over 5 MB. The picture that it gives back takes the place of the first one when it is on the Pi, and in the same step its note stands at the picture. The note is no part of your text: the draft and the message keep it beside the path of the picture (`note` in `chat-store.ts`), so it stays, moves and goes with the picture, also after a reload. The agent gets the text, then the note, then the line of the picture. Until the changed picture is there the message waits, also when the upload fails, and the tool can open it again. To empty the box does not drop it; "Take the picture away", another picture and closing the page do. The tool says when a person is at work in it (`onOpen`, `onClose`): between the two it stays, also when the line is lost, another tab sends the message, the chat ends or takes no more text, or another agent takes over. The box then stays until the changed picture is on the Pi. When another tab changed or removed the picture beside the text since the tool was opened, such as by sending it, the changed one waits for a press of "Send the picture again". The place is empty after a reload, because the page then has the file no longer.
- **Question:** a card with exactly the answers that the engine offers. While the chat sees an open record of the question, the answer goes through it, without a key: chosen options and your own words. Without an open record you can choose options when the program takes keys and the engine can read its dialog: the engine types them. Pi takes no keys, so you then answer in its terminal. When the engine offers none, the card is text, with the link to the terminal.
- **Stop:** while a turn runs.
- **No chat:** the text of the screen with its time. It is no live view; "Read again" reads it once more.
- **Lost link:** the chat stays, marked as old, with no status, and takes no command. The plugin reads it again by itself after 1, 2, 5 and then each 10 seconds.

## How it writes

Each command goes to the engine of the chat, on its standard input: `prompt.send`, `turn.stop` or `request.respond`. The engine does all checks at the terminal and the typing. This plugin never uses `hc` itself.

A command names what the owner saw: the session, for a stop also the turn and the turn counter of hc (`core_turn`), and for an answer the request. The server compares that with the chat as it knows it, in the same step in which it writes. When the chat is not live, is a guess, has another session, or when the request is gone or came anew, nothing is written. The engine compares the session, and the words of the request by its `digest`, once more with what it knows itself: a busy Pi can be behind it. An answer through a record goes only while the record on the disk still asks the same, for the same call.

| State | Meaning |
| --- | --- |
| Sending | The engine has the command, and its answer is not there yet. |
| Delivered | The engine has the receipt, or the chat shows the message with a time after the send. |
| Not sent | No message, answer or stop reached the agent. For an answer by keys, a key that scrolls the terminal down can have gone out. The reason follows, and the message stays until you send it, change it or drop it. |
| Not known | The answer got lost, or the engine itself is not sure. It can have reached the agent. |

A held message waits again only if the engine confirms that the turn changed before it typed anything. After "not known", only the button "Send again" sends that message, and a card stays closed. The button is off in each tab while a command to this agent waits for its answer, and in the first 5 seconds of a message without one. When the last page closes while a command is on its way, the engine gets more time to finish it. The next page shows the chat at once, and takes no command until that one is settled.

## Limits

- A Pi takes its first message here: it names its session before the file is there. The engine sends it only while there is still no file, and never for a session whose file it saw before. Any other agent takes the first one in its terminal.
- hc does not say which process wrote a record, and can keep the record of a Pi that crashed. So the first message goes only when the record `pi-process` names the session of the chat and the process that is in front now. Clocks and the start time of a process do not count. An ID that a person chose (`--session-id`) works too when it has only letters, digits and hyphens. Pi also takes others, such as `demo_a`: then the chat names no session. In each other case the page says to type in the terminal, also for a Pi that has only the extension of Herdr. After the first message in the terminal, the chat takes text.
- After Ctrl+Z, another Pi in the same terminal writes its own records over those of the stopped one. When the stopped one is in front again before its first message, the chat sends it none. After `/new` in it, the chat takes text.
- When a Pi crashed, the system can give its process number to a new Pi in the same terminal. Until that one writes its own record, a first message for the old session goes to it. This is accepted.
- Two Pis that a person starts one after the other in one terminal with the same `--session-id`, before any message, are one session for the chat. The first message goes to the one in front. This is accepted.
- Of a launcher that waits for Pi, hc names the launcher as the process in front, and not Pi. Then the first message goes into the terminal. A launcher that ends in `exec` is fine: Pi keeps its process number. A shell of the owner other than sh, bash, zsh, dash, ksh or fish waits too (`tenant.hc-start`).
- The rule needs nothing of Linux, so it holds on macOS too. It was not tried there.
- Text goes to agents on this machine, and to a coordinator on another one when its harness allows it (`remote.sends` in `engine/`); Pi does not. The engine decides it.
- The text goes to the program unchanged. One that begins with `/` can run a command of the program, such as `/clear`, and one with `!` can start its shell mode.
- A text or a stop for a session that is over, for example after `/clear`, is refused. For a stop, hc has no such condition: a session that changes in the moment of the key can still get it.
- An answer goes by keys only when the question has no open record and the program takes keys; Pi never does. Then the engine checks the screen before each key. When somebody moves the cursor in that terminal between the check and the key, the key can choose something else. Keys go out only after a read that found no open record. The question hook of the tenantext kit writes such a record, but not for each question.
- Some programs write a question into their session file only after the answer. Without an open record, the page then says only that a question waits in the terminal.
- A stop can end the next turn when the Pi has not read the new state yet. The snapshot of the engine has no `core_turn`, so until the first change of the state only the turn is compared.
- "Delivered" from the chat compares the clock of this device with the one of the agent's machine. When this device is ahead, a message can stay "not known". When it is behind, an earlier message with the same text can count as the proof.
- The draft and the messages are an exception to the rule of Pi Roam that browser state is a page slot (`apps/roam/docs/page.md`): the plugin uses `localStorage` itself, because all tabs must have the same text at each moment and a page slot is a copy for each page.
- A full browser storage makes room for them: page slots go, those used longest ago first and drafts last. When that is not enough, or the browser refuses its storage, a new text stays in this page only until a later write can store it. A write in one chat also makes this room for a text of another chat that waits. A reload before that loses it. A message that the browser has no room to keep does not go out, and the box says so: after a reload, its draft would show as a text that was never sent. A browser that stores nothing at all has no such draft, so there the message goes.
- The unsent text and the messages of a chat whose terminal ended stay stored on this device until you drop them in the inbox. Those of a machine that never comes back, or that got another name, stay stored and no page shows them. When another machine takes the old name, they show as texts of an ended chat, although that chat can go on under the new name.
- When you write in two tabs of one chat at the same time, the last key counts for the text.
- When you send the same text two times in a row, another tab can take the first one in the chat as the proof of the second. If the second one is refused then, no tab shows it.
- What core 0.2.2 left in a chat is taken over when that chat opens (`old-draft.ts`). Beside a newer text it shows above the box as "Not sent". When there is no room to take it over, it stays stored and the chat does not show it; each opening of the chat tries again.
- The draft belongs to the terminal, not to the session or the agent: another agent in the same terminal has it in its box. hc gives an address one time only, but a new core of hc counts from `t1` again. The page notes the start of the terminal beside the texts, and moves the texts of an earlier one out of the box (`kept-for.tsx`). A text from before version 0.9.0 has no such note until its chat shows: a new terminal with its address still has it in the box. The later start counts: when the clock of the machine went back, the texts of the earlier terminal stay in the box. A tab that slept through such a change shows the old chat with the box of the new one until its link is back, so what you type there is for the new one. A message from there is refused, as the session is another one.
- "Always allow" and other choices of the program itself are in the terminal only.
- A new card takes no press in its first 0.6 seconds, so that a press meant for the card before it does not answer it. A request that comes again with other words counts as new: its picks go too.
- The live part of a chat has the last 30 turns of its session, also while it stays open: a new turn drops the oldest one with its long texts. The page says how many turns are before them.
- The engine reads at most two chats of other machines at once, for all programs of the user. A third one waits and tries again.
- A picture that went into the terminal of the agent itself, or that a tool read, does not show: the engine says nothing of it. In a chat of another machine the lines `[image: <path>]` stay text.
- Pictures go after 7 days: Herdr deletes its own ones, and this plugin deletes its own ones when the next picture comes. The chat then says that the picture cannot be shown. A draft with such a picture does not go until the picture is taken away.
- One picture for each message, and only to agents on this machine. A picture that was taken away stays in the folder until its 7 days are over.
- The agent can ask for a permission to read the file, because it is outside its folder. The chat pane of Herdr shows a picture from here as its line of text.
- The screen of a terminal on another machine cannot be read.
- In the core edition, some links open a chat that the engine refuses: `tenant.hc-agents`, `tenant.hc-files`, `tenant.owner-tasks` and `tenant.hc-window` only look whether this plugin is installed, and this plugin goes by the program name that hc reports, which hc can keep for a plain shell. The page then says that there is no chat, sends nothing, and links to the terminal when `tenant.hc-terminal` is there.

## Where the engine differs from what one expects

- A terminal without a chat record can still have a chat. Then the page warns that it can be of another agent. The page also warns when the session has no name (`session` is null), and when rows come after `no_session_file` with no new `hello`.
- For a terminal of another machine that has a session name, the engine says `other_machine` in place of `guessed`. The page cannot warn there.
- The engine says `read_failed` once, and nothing when the read works again. So the page counts the chat as lost, and the plugin starts a new stream.
- A `request.open` line for a question names its item in the chat when it has a record or the session shows the call (`""` before that, and for a permission or a login). With a record, the item can come before its row. The page still compares the text of the question, so it shows it once.
- The words of the engine for a refusal are English sentences. The page shows them as they are.
- A summary of a compacted session is a notice in the chat, not a prompt.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it. `npm test` runs the server tests against `test/stand-in-bridge.mjs`, the engine itself with a scripted `hc` (`test/stand-in-hc.mjs`), and the page tests.

The parts for harnesses other than Pi are in the full edition only (`docs/branches.md`, "Editions"). `HARNESSES.md` there says what they do.
