# Reference of the routes

The HTTP contract of the plugin `tenant.phone-desk`, version 1, for the Android app and for somebody who writes another client. The routes give the open questions and the agents, take answers, and read and write the chats of the coordinators.

| Route | What it does | Types |
| --- | --- | --- |
| [`GET /x/tenant.phone-desk/info`](#get-info) | Says that this Pi has the phone desk | `wire.ts` |
| [`GET /x/tenant.phone-desk/v1/desk`](#get-desksincehold) | Questions, agents, and your answers | `wire.ts` |
| [`POST /x/tenant.phone-desk/v1/press`](#post-press) | Takes an answer to a question | `wire.ts` |
| [`GET /x/tenant.phone-desk/v1/chats`](#get-chatssincehold) | The list of chats | `chat-wire.ts` |
| [`GET /x/tenant.phone-desk/v1/chat`](#get-chataddresssinceholdlimit) | One chat | `chat-wire.ts` |
| [`POST /x/tenant.phone-desk/v1/act`](#post-act) | Sends a text to a chat, or stops the agent | `chat-wire.ts` |

## Rules for the routes below `v1`

- Each request has the header `Authorization: Bearer <token>`.
- Only an owner of the Pi gets an answer. The Pi checks the sign-in before the work and again before the answer.
- A time is in milliseconds since 1970 by the clock of the Pi, and `0` when it is not known. A chat of another machine has the times of that machine.
- Ignore a field or a word that you do not know. Read an unknown state of an act as `unsure`.
- `pi` is the name of the Pi. It is the same in each answer.
- An older Pi can have no chat routes. It then answers 404, or with its web page.

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | JSON | The answer |
| 400 | `{ "v": 1, "error": "bad_press" }`, `"bad_chat"`, or `"bad_act"` | The request does not match the contract. The Pi took nothing from it, but it can have taken an earlier request with the same name |
| 401 | None | No owner is signed in with this token |
| 429 | `{ "v": 1, "error": "too_many" }` | Too many acts or chats. The Pi took nothing. Ask again later, for an act with the same name |

## The long poll

`desk`, `chats`, and `chat` can wait for a change. Each answer has a `cursor`. Send it back as `since`, with the seconds to wait as `hold`, from 0 to 600. The answer comes at the first change, or when the time is over. If the Pi does not know your `since`, it sends the full answer without waiting for a change. The first answer about a chat or the list can still take 4 seconds.

One sign-in can have 4 waiting requests on `desk`, and 4 on `chats` and `chat` together. One more ends the oldest.

## `GET info`

This route is public. It answers `{ "desk": "pi-roam-phone-desk", "v": 1 }`, and says nothing about the owner, the Pi, or its state.

## `GET desk?since=&hold=`

| Field | Meaning |
| --- | --- |
| `questions` | The open questions. `kind` is `dialog` when a press can answer the question, else `terminal`. The entry page says [which questions these are](../README.md#which-questions-the-phone-can-answer) |
| `ended` | The questions that ended lately |
| `presses` | The presses of this sign-in |
| `agents` | Up to 200 agents. Commandr, the agents that wait for the owner, and the coordinators come before the others when there are more. |
| `agentsTotal` | How many agents run |
| `pages` | The paths `chat` and `terminal` on this Pi, for a browser that is signed in as an owner |

With `tenant.hc-window`, an agent has `role`, `spaceId`, `lead`, and the name of its space. An agent without `spaceId` has the whole label `<space> / <tab>` in `space`.

In a path of `pages`, replace `{address}` with the `address` of the question or the agent, unchanged: `t7`, or `laptop/t7`. The path `terminal` needs the plugin `tenant.hc-terminal`. The Pi does not check that it is on.

## `POST press`

A press is an answer to a question. The Pi stores it before it answers `taken`. It delivers the presses of one question one after the other, and goes on with the open ones after a restart.

A press ends as `refused` with `not_taken` when the terminal does not show the question as it opened. No key that answers was typed, at most one that scrolls the terminal down. The owner can press again.

## `GET chats?since=&hold=`

The coordinators that have a chat in the plugin `tenant.hc-chat`, 100 at most. First comes Commandr, the coordinator in the space `commandr` on the machine of the Pi. It directs all others. The others of this machine follow, then those of other machines. In each group, the ones that wait for the owner come first.

The Pi reads the list and a chat only while a client asks for it, and for 60 seconds after that.

| Field | Meaning |
| --- | --- |
| `state` | `live`, or a state of the next table |
| `readAt` | When the Pi read the list. It reads every 30 seconds. A new read without a change does not end the long poll |
| `chats` | For each chat `address`, `name`, `title`, `space`, `machine`, `commandr`, `state`, `waitsFor`, and `updatedAt`. `machine` is `""` for the machine of the Pi. `updatedAt` is the last change of the chat |
| `acts` | [The acts](#the-state-of-an-act) of this sign-in |

| `state` of the list | Meaning |
| --- | --- |
| `starting` | The Pi did not read the list yet |
| `lost` | The last read failed, and `chats` is an earlier list |
| `no_hc` | hc, the program that holds the terminals, does not answer |
| `no_chat` | This Pi does not have the plugin `tenant.hc-chat` |

The `state` of a chat is `blocked`, `working`, `done`, `idle`, `error`, or `unknown`. `waitsFor` is `question`, `permission`, `auth`, or `""`.

## `GET chat?address=&since=&hold=&limit=`

One chat. `limit` is the number of rows of a page: 60 without it, and 300 at most. The Pi follows 6 chats at one time.

| Field | Meaning |
| --- | --- |
| `kind` | `reset`, `change`, or `older`, as the next table says |
| `run` | The numbering of the rows. Compare `n` only inside one `run` |
| `rows` | The rows, in no order. Sort them by `n` |
| `more` | In a `reset` and an `older`: the Pi has rows before these |
| `head` | [What is known beside the rows](#the-head-of-a-chat) |
| `acts` | [The acts](#the-state-of-an-act) of this sign-in for this chat |

| `kind` | Meaning |
| --- | --- |
| `reset` | `rows` are the newest rows. They replace all rows that the client has |
| `change` | `rows` are new or changed, and `gone` has the keys of the removed ones |
| `older` | A page of older rows |

These rules hold for the rows:

- To get a page of older rows, add `run=<run>&before=<n>` with the lowest `n` that you have. This request does not wait, and its answer has your `since` as `cursor`. If the numbering changed meanwhile, the answer is a `reset`.
- A row of a `change` can be older than all rows that you have. While you know that rows are missing before your own, leave it out. The page of older rows brings it.
- The rows of one answer have 768 KB at most, or are one row. The next request brings the rest at once.
- A chat has its last 30 turns. `head.earlierTurns` counts the ones before them.

### The kinds of rows

Each row has `key`, `n`, `at`, `cut`, and `kind`. `cut` says that the row has only the start of a long text.

| `kind` | Fields |
| --- | --- |
| `prompt` | `text`, and `from`: who sent it with `hc send`, or `""` |
| `message`, `notice` | `text`. The message of an agent is Markdown |
| `thinking` | `size` in characters |
| `tool` | `tool`, `header`, `arg`, `size`, and `status`: `running`, `ok`, `error`, or `unknown` |
| `question` | `questions` with `header`, `text`, `options`, and `answer`, and `status`: `open`, `answered`, or `cancelled`. Answer it through `press` |

### The head of a chat

The type `ChatHeadWord` in `chat-wire.ts` lists all fields. These have rules:

| Field | Meaning |
| --- | --- |
| `link` | `connecting`, `live`, `lost`, `ended`, `refused`, or `no_chat`. The rows and the state are current only with `live` |
| `write`, `guessed` | A chat takes a text only when `write` is `yes` and `guessed` is `false` |
| `coreTurn` | `-1` when it is not known |
| `asks` | The open questions. `item` is the part after the `\|` in the key of the `question` row. `q` is the name of the same question in `desk`. Only both together say which question a row is |

## `POST act`

An act is a text for a chat, or a stop of the agent. The body is JSON of 256 KB at most:

| Field | Meaning |
| --- | --- |
| `v` | `1` |
| `act` | The name of the act: `a_` and a random UUID in small letters. Each act needs a new name |
| `kind` | `send` or `stop` |
| `pi`, `address`, `session` | What the owner saw. The answer of `chat` has the three |
| `text` | Only for `send`: 1 to 60,000 bytes of UTF-8, without NUL, and not only blanks. The program gets it unchanged |
| `turn`, `coreTurn` | Only for `stop`: `head.turn` and `head.coreTurn` as the owner saw them |

You can send the same act again as often as you like. The answer is the present state of the first one.

These limits hold for one sign-in:

- It can send 20 new acts in a minute, and 8 can wait. A repeat does not count.
- An act stays in `acts` for an hour after its last change of state.
- The Pi knows the name of an act for 30 days. Do not send the act again after that, because it would be a new one.

The texts to one chat go in their order. A stop does not wait for a text.

### The state of an act

The answer, and each entry of `acts`, has `act`, `kind`, `address`, `state`, `why`, `reason`, and `at`:

| `state` | Meaning |
| --- | --- |
| `taken` | The Pi stored the act. It is on its way, or waits for a chat that is not live yet: a text up to 30 seconds, a stop up to 10. A text goes to no agent later than 120 seconds after `taken`, and a stop not later than 10 |
| `arrived` | The agent has it. This state is final |
| `refused` | Nothing reached the agent. This state is final. `why` has the reason, and `reason` can have the words of the chat engine |
| `unsure` | The act can have reached the agent. It can still become `arrived`, when the chat shows the text |

The Pi marks an act as sent before the chat engine gets it. So after a crash in that moment the act is `unsure`, and the Pi does not send it again. The Pi keeps the words of a text only until the act is final, or for 30 days when it is `unsure`.

### The words in `why`

| `state` | `why` | Meaning |
| --- | --- | --- |
| `arrived` | `""` | The chat engine has the receipt of a text |
| `arrived` | `shown` | There is no receipt, but the chat shows the same text in a later turn. Somebody else can have typed it |
| `arrived` | `stopped` | The stop ended the turn. No other word says that |
| `arrived` | `still_working`, `unknown` | The stop key went out, and the turn may go on |
| `arrived` | `exited` | The program ended |
| `refused` | `late` | The time of the act was over before it could go out |
| `refused` | `other_pi` | The act was for another Pi |
| `refused` | `not_live`, `waits`, `guessed`, `read_only`, `other_session`, `other_turn`, `too_long`, `bridge` | The chat did not take it |
| `unsure` | `name_used` | Another sign-in has an act of this name. It can be the same act |
| `unsure` | `lost`, `silent`, `bridge`, `restart` | No receipt came. With `restart`, the Pi restarted meanwhile |

For `shown`, one prompt in the chat stands for one act. When the same words went out twice and show once, the later act stays `unsure`. Blanks around a text do not count.

The app counts the 30 days by its own clock. If the clock of the Pi or the phone is wrong by days or weeks, a text whose answer was lost can go out a second time.
