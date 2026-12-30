# The chat routes of the phone desk

The contract between this plugin and the phone app for chats: read and write to Commandr and the coordinators. The types are in `chat-wire.ts` here and in `ChatTypes.kt` of the app (`apps/roam-android/wire`).

The routes are an addition to version 1. `desk` and `press` did not change, so an app without chats works as before. A Pi without these routes answers 404, or with its web page: the app then shows no chats.

All data comes from the plugin `tenant.hc-chat`, from the same objects that its own page reads. One chat has one child program, whoever reads it. Each text and stop goes through the checks of that plugin.

## Rules for all routes

- The address starts with `/x/tenant.phone-desk/v1`. Each request has `Authorization: Bearer <token>`.
- Only an owner of the Pi gets an answer. Every other request gets 401. The sign-in is checked before the work and again before the answer.
- A time is in milliseconds since 1970 by the clock of the Pi, and `0` when it is not known. A chat of another machine has the times of that machine.
- A field or a word that a reader does not know is ignored. An act state that it does not know counts as `unsure`.
- `pi` is the name of the Pi, as in `desk`.

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | JSON | The answer. |
| 400 | `{ "v": 1, "error": "bad_chat" }` or `"bad_act"` | The request does not match the contract. Nothing was taken by this request; an earlier one with the same name can have been. |
| 401 | none | No owner is signed in with this token. |
| 429 | `{ "v": 1, "error": "too_many" }` | Too many acts or chats. Nothing was taken: ask again later, with the same name for the act. |

## The long poll

An answer has a `cursor`. Send it back as `since` with `hold`, the seconds to wait (0 to 600). The answer comes at the first change, or when the time is over. A `since` that the Pi does not know gets the full answer at once. One sign-in has at most 4 requests that wait on `chats` and `chat` together: a fifth one ends the oldest. The holds of `desk` count apart.

The Pi reads the list and a chat only while the phone asks for it, and 60 seconds longer. It follows at most 6 chats at one time.

## `GET chats?since=&hold=`

The coordinators that have a chat. Commandr is first: the coordinator in the space `commandr` of the Pi's machine. Then come the others of this machine, then those of other machines, each with the ones that wait for the owner first.

| Field | Meaning |
| --- | --- |
| `state` | `live`; `starting`: not read yet; `lost`: the last read failed, and `chats` is an earlier list; `no_hc`: hc does not answer; `no_chat`: this Pi has no `tenant.hc-chat` |
| `readAt` | When the list was read. It is read each 30 seconds. A new read without a change does not end the long poll. |
| `chats` | `address`, `name`, `title`, `space`, `machine` (`""` is the Pi's own), `commandr`, `state`, `waitsFor`, `updatedAt` (the last change of the chat) |
| `acts` | The acts of this sign-in, see below |

`state` of a chat is `blocked`, `working`, `done`, `idle`, `error` or `unknown`. `waitsFor` is `question`, `permission`, `auth` or `""`.

## `GET chat?address=&since=&hold=&limit=`

One chat. `limit` is the number of rows of a page (60, at most 300).

| Field | Meaning |
| --- | --- |
| `kind` | `reset`: `rows` are the newest rows, in place of all that the phone has. `change`: `rows` are new or changed, and `gone` has the keys of removed ones. `older`: a page of older rows |
| `run` | The numbering of the rows. Compare `n` only inside one `run`. |
| `rows` | Rows in no order: sort by `n` |
| `more` | Of `reset` and `older`: the Pi has rows before these |
| `head` | What is known beside the rows |
| `acts` | The acts of this sign-in for this chat |

- A page of older rows: add `run=<run>&before=<the lowest n of the phone>`. It does not wait, and its `cursor` is the `since` of the request. When the numbering changed meanwhile, the answer is a `reset`.
- A row of a `change` can be older than all rows of the phone. Leave it out while the phone knows that rows are missing before its own: the page brings it.
- The rows of one answer have at most 768 KB, or are one row. The rest comes with the next request at once.
- A chat has its last 30 turns. `head.earlierTurns` counts the ones before them.

A row has `key`, `n`, `at`, `cut` (only the start of a long text) and `kind`:

| `kind` | Fields |
| --- | --- |
| `prompt` | `text`, `from`: who sent it with `hc send`, or `""` |
| `message`, `notice` | `text`; the message of an agent is Markdown |
| `thinking` | `size` in characters |
| `tool` | `tool`, `header`, `arg`, `size`, `status`: `running`, `ok`, `error` or `unknown` |
| `question` | `questions` with `header`, `text`, `options`, `answer`; `status`: `open`, `answered` or `cancelled`. It is answered through `press` |

`head` has the fields of the head in `tenant.hc-chat`, without the open requests and the thinking level. `link` is `connecting`, `live`, `lost`, `ended`, `refused` or `no_chat`. Only with `live` are the rows and the state current. A text goes only to a chat with `write` = `yes` and `guessed` = `false`. `coreTurn` is `-1` when it is not known. `asks` has the open questions: `item`, the part of the key of the `question` row after `|`, and `q`, the name of the same request in `desk`. Only these two together say which question a row is.

## `POST act`

A text or a stop, as JSON of at most 256 KB:

| Field | Meaning |
| --- | --- |
| `v` | `1` |
| `act` | The name: `a_` and a random UUID in small letters. One name is one act. |
| `kind` | `send` or `stop` |
| `pi`, `address`, `session` | What the owner saw: from the answer of `chat` |
| `text` | Of `send`: 1 to 60,000 bytes of UTF-8, no NUL, not only blanks. It goes to the program unchanged. |
| `turn`, `coreTurn` | Of `stop`: `head.turn` and `head.coreTurn` as the owner saw them |

The answer, and each entry of `acts`, has `act`, `kind`, `address`, `state`, `why`, `reason` and `at`:

| `state` | Meaning |
| --- | --- |
| `taken` | The Pi stored it. It is on its way, or waits up to 30 seconds (a stop 10) for a chat that is not live yet. 120 seconds after `taken` (a stop 10) it goes to no agent any more. |
| `arrived` | The chat engine has the receipt. With `why` = `shown` there is no receipt, but the chat shows the same text in a later turn: somebody else can have typed it. For a stop, `why` says what the stop key did: `stopped`, `still_working`, `exited` (the program ended) or `unknown`. Only `stopped` says that the turn is over. |
| `refused` | Nothing reached the agent. `why` says the reason, and `reason` can have the engine's own words. |
| `unsure` | It can have reached the agent. `why` is `lost`, `silent`, `bridge`, `restart` or `name_used`: another sign-in has an act of this name, which can be the same act. |

- **One time:** the Pi stores the act before it answers `taken`, and marks it as sent before the engine gets it. Send the same act again as often as you like: the answer is the present word on the first one. After a crash of the Pi in the moment of sending, the act is `unsure` and does not go out again.
- `arrived` and `refused` are final. `unsure` can still become `arrived`, when the chat shows the text. One prompt in the chat stands for one act: when the same words went out twice and show once, the later act stays `unsure`. Blanks around a text do not count.
- Words of a refusal: `not_live`, `waits`, `guessed`, `read_only`, `other_session`, `other_turn`, `too_long`, `bridge`; `late`: its time was over before it could go out; `other_pi`: it was for another Pi.
- An act stays in `acts` for an hour after its last word. The Pi knows its name for 30 days: do not send it again after that, because it would be a new act.
- At most 20 new acts in a minute for one sign-in, and 8 that wait. A repeat does not count.
- The texts to one chat go in their order. A stop does not wait for a text.
- The Pi keeps the words of a text only until it is settled, or for 30 days when it is `unsure`.

## Limits of the phone app

- The app counts the 30 days by its own clock: when the clock of the Pi or of the phone is wrong by days or weeks, a text whose answer was lost can go out a second time.
- The app does not know which owner is signed in: sign out before another person signs in on the same phone, or that person sees your texts.
