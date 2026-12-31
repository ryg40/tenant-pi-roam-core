# The chat engine

This page describes the program in `engine/` that reads the chats and types for the owner: how it starts, how it finds a chat, what it checks before it types, and the lines that it prints. It is for a person who changes the engine or `bridge.ts`.

## How it runs

`bridge.ts` starts `engine/main.mjs` as a child program with the Node of the Pi. The page and the rest of the plugin never use `hc` themselves.

| Mode | Gives |
| --- | --- |
| `list` | The agents, for the inbox |
| `terminals` | All terminals of `hc`, to know which ones ended |
| `screen <address>` | The text of the screen of one terminal |
| `history <address> <created-ms> <index>` | One chat before a handoff |
| `stream <address>` | One open chat, live. It also takes the commands of the owner |

`list` waits at most 1 second for the times of the last changes.

## Where it looks for hc

The engine finds `hc` on the `PATH` of the server. The variable `HC_SOCKET` names the socket of `hc`. Without it:

1. With `XDG_RUNTIME_DIR`, `hc` finds its socket itself.
2. Without it, and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`. `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`.
3. Without it, but with that folder, the socket is `/run/user/<uid>/herdr-core/<session>.sock`. If `hc` started before the folder was there, the file `core.lock` in the state folder still names the socket of case 2, and the engine takes that one.

`<session>` is `$HC_SESSION`, else `default`. In cases 2 and 3, a `socket` in the `config.toml` of `hc` is not read.

## How it finds a chat

An agent names its session with the record `desktop-chat` on its terminal. It puts each question into the folder of the requests. For Pi, an extension writes both: the one of `tenant.hc-start`, or `pi-session.js` of a fork of Herdr. The engine only reads them.

Without the record, the chat is a guess. The page warns that it can be of another agent, and the chat takes no text.

### The first message of a Pi

A Pi names its session before the file of the session is there. The engine sends a first message only while there is no file, and never for a session whose file it saw before.

It also needs the record `pi-process`, with the session of the chat and the number of the process that is in front now. Only the extension of `tenant.hc-start` writes that record. In each other case, the first message goes into the terminal. After it, the chat takes text.

- An ID that a person chose with `--session-id` works when it has only letters, digits, and hyphens. With another one, such as `demo_a`, the chat names no session.
- Of a launcher that waits for Pi, `hc` names the launcher as the process in front. Then the first message goes into the terminal. A launcher that ends in `exec` works. A shell other than sh, bash, zsh, dash, ksh, or fish waits too.
- After Ctrl+Z, a second Pi in the same terminal writes over the records of the stopped one. When the stopped one is in front again before its first message, the chat sends it none. After `/new` in it, the chat takes text.
- Accepted: when a Pi crashed, a new Pi in the same terminal can get its process number. Until the new one writes its record, a first message for the old session goes to it.
- Accepted: two Pis that a person starts one after the other with the same `--session-id`, before any message, are one session for the chat.

The rule needs nothing of Linux. Nobody tried it on macOS.

## What it checks before it types

A command names what the owner saw: the session, for a stop also the turn and `core_turn`, and for an answer the request. The server compares them with the chat that it knows, in the same step in which it writes the command. It writes nothing when one of these is true:

- The chat is not live, or it is a guess.
- The chat has another session.
- The request is gone, or it came again with a new `rev`.

The engine compares the session, and the `digest` of a request, once more with what it knows itself. It then reads the terminal again. The text goes in with `hc send`.

- **A held message, a model change, and a text for a coordinator** go only into an input that is visibly empty. A held message waits again only when a new turn began before anything was typed. When a model change is not confirmed, or the list of Pi stays open, the engine refuses the commands that wait behind it.
- **A stop** has no such condition in `hc`. A session or a turn that changes at the same moment can still get the key. The snapshot has no `core_turn`, so until the first change of the state only the turn is compared.
- **An answer through a record** goes only while the record on the disk still asks the same, for the same call. The question hook of the tenantext kit writes such records, but not for each question.
- **An answer by keys** goes only after a read that found no open record. The engine checks the screen before each key. Pi never takes keys, so a question of Pi without a record is answered in its terminal. After a refusal, a key that scrolls the terminal down can have gone out.

A command whose answer was lost is never sent again by the server. When the last page closes while a command is on its way, the engine gets 20 seconds more. The next page takes no command until that one is settled.

## The lines of the engine

`list`, `terminals`, and `screen` print one JSON document. `stream` and `history` print one JSON object for each line. An error is `{ type: "error", code, text }`.

| Line of `stream` | Fields |
| --- | --- |
| `hello` | `v`, `agent`, `can_send`, `read_only_reason`, `created_ms` (the start of the terminal). It comes again when one of them changes, also for another session |
| `session.snapshot` | `session`, `state`, `kind`, `confirmed`, `model`, `level` (`null` when the file names none), `turns_total`, `turns_sent`, `has_parent` (whether `skill.before` names an earlier chat). The items of the last 30 turns follow, then `session.ready` |
| `session.changed` | `session`. A new snapshot follows |
| `session.model` | `model` and `level`, when one of them changed after the snapshot |
| `session.state` | `state`, `kind`, `msg`, `core_turn`, `confirmed`, `has_parent`, when one of them changed |
| `turn.start`, `turn.end` | `turn`, `at`. At the start `user` with `text`, `from`, `hc_from`, or `notice`. At the end `reason` |
| `message`, `thinking` | `turn`, `item`, `text`, `at` |
| `tool.start`, `tool.end` | `turn`, `item`. At the start `tool`, `header`, `arg`, `at`. At the end `status`, `output`, `truncated` |
| `question.open`, `question.answered` | `turn`, `item`. First `questions`, then `state` and `answers` |
| `item.removed` | `turn`, `item` |
| `request.open` | `id`, `item`, `digest`, `kind`, `summary`, `method`, `respond`, and `questions`, or `tool`, `arg`, `arg_truncated` |
| `request.closed` | `id` |
| `command.result` | `id`, `result` (`accepted`, `refused`, `unconfirmed`), `reason`. After an accepted answer also `way` (`record`, `hook`, `keys`) |
| `exit` | `reason` |

- `state` is `done` until somebody looked at the last turn (the label `herdr.seen`), then `idle`. `list` and `session.snapshot` have the same.
- `confirmed` says that the agent that runs names this session now. It is false between two sessions, and while an agent without a record runs. The rows of the last session stay then.
- `item` of a request is the item of the question in the chat, or `""` without a call. `digest` is a hash of what the request asks, for a question also of its call.
- An older turn than the last 30 gets no items any more.

`history` prints the lines of the turns, then `handoff` with `from`, `to`, `at`, `more`, and `file` (`read`, `missing`, `remote`). When there is no such chat, it prints `history.end`.

Two values of `read_only_reason` can also come while a chat is open. The chat stays, and `hello` comes again when the reason changes:

- `unsupported_agent`: no agent with a chat is in front. It ended, or a person stopped it with Ctrl+Z. The engine cannot tell which.
- `no_record`: an agent is in front and does not name the session. It is another process than the one that did, it was away meanwhile, or its own status went away. The last one comes when a Pi stops its screen for an external editor or another TUI mode: `hc` then drops the records of the terminal. At `/new`, `/resume`, `/fork` and `/reload`, only the record goes for a moment, so this value does not come.

`stream` takes one JSON object for each line on its standard input. Each has an `id` and the `session` that the owner saw:

| Command | Other fields |
| --- | --- |
| `prompt.send` | `text`. Optional `when`: `idle` for a held message, `model` for a model change. Optional `to`: `coordinator` |
| `turn.stop` | None |
| `request.respond` | `request_id`, `digest`, `decision`, and for a question `answers` |

### What can surprise you

- A terminal without a record can still have a chat. The page also warns when `session` is `null`, and when rows come after `no_session_file` with no new `hello`.
- For a terminal of another machine that has a session name, the engine says `other_machine` in place of `guessed`. The page cannot warn there.
- The engine says `read_failed` once, and nothing when the read works again. So the page counts the chat as lost, and the plugin starts a new stream.
- A question with a record can have its `item` before its row is there. The page compares the text of the question, so that it shows the question once.
- The reason of a refusal is an English sentence. The page shows it as it is.
- A summary of a session that was made shorter is a notice, not a prompt.

## Handoffs

At a handoff, the kit writes up to 20 predecessors to the label `skill.before` of the new terminal. Until the label is there, only the chat of now shows. `history` reads an earlier session only when a reader reaches its handoff, with the same file checks as the live chat. The read works after a restart of the server.

## Beside the Herdr app

Both can run at the same time, for the same chat. The engine uses these places of the Herdr app, with the same names and forms, and makes them when they are not there. They are in the home folder of the user. Do not rename these places while one of the two still runs from an older version.

| Place | For |
| --- | --- |
| `.local/state/herdr-app/chat-requests/`, or `$HERDR_CHAT_REQUESTS_DIR` | The questions of the agents, their answers, and receipts. The first answer file counts, and a second one is refused |
| `.local/state/herdr-app-claims/question-claims/` | One file for each question that is answered by keys or through the hook of the tenantext kit. Who makes it answers |
| `.local/state/herdr-app-claims/remote-streams/` | Two slots for the chats of other machines, for all programs of the user |

## Where it comes from

The engine comes from the chat bridge (`mods-local/chat-pane/`) of [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), and is changed. Its license is Apache-2.0: [engine/LICENSE](../engine/LICENSE). Some rules of its text come from other projects, and the files name them.

It is a copy of its own, so a change there does not come here by itself. It leaves out what only the pane of Herdr, the phone, or servr need: the command `question.answer`, the lookup of a session that a skill saved for a pane, line numbers, and fields that no page shows.
