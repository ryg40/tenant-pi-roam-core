# Phone desk

Serves the version 1 HTTP contract for the phone app under `/x/tenant.phone-desk/v1` (for owners of this Pi only), plus public capability and Android sign-in link routes.

To show space names and roles, install `tenant.hc-window` from the same build. The desk uses version 2 of its `followed` object. To show and answer questions and chats, install `tenant.hc-chat` from the same build too.

## Routes

- `GET /x/tenant.phone-desk/info`: public JSON response `{ "desk": "pi-roam-phone-desk", "v": 1 }` (`Cache-Control: no-store`), naming the phone desk of Pi Roam and its wire version, and nothing about the owner, the Pi, or its state.
- `GET /x/tenant.phone-desk/v1/desk?since=<cursor>&hold=<seconds>`: returns the full open questions, recent ended questions, presses of the caller's sign-in, and up to 200 agents from `tenant.hc-agents` with `role`, `spaceId`, `lead`, and space names enriched from `tenant.hc-window` when installed (an agent without `spaceId` keeps its whole label, `<space> / <tab>`; Commandr, waiting agents, and coordinators are prioritized over idle non-coordinators; `agentsTotal` counts all). Holds until a change or the requested hold time (at most 600 s), with at most 4 held requests per sign-in, and checks the sign-in again right before answering.
  `pages` has the paths of a chat and of a terminal on this Pi (see below).
- `POST /x/tenant.phone-desk/v1/press`: stores a press in SQLite before returning `taken`, then delivers presses for each question one after the other and recovers open presses after a restart.
- `GET /x/tenant.phone-desk/v1/chats`, `GET .../chat` and `POST .../act`: the chats of Commandr and the coordinators, from `tenant.hc-chat`. [CHATS.md](CHATS.md) is their contract.
- `GET /_pi-roam/sign-in/link/`: on an Android phone, the page of a sign-in link asks first where to use the link: **Open in the Pi Roam app** or **Sign in in this browser**. The page itself does not use the link. Every other browser gets the page of `pi.sign-in`, unchanged. The secret goes only to the package `dev.tenant.roam`.

## Which questions the phone can answer

The same ones as the chat page of `tenant.hc-chat`. A question has `kind` = `dialog` when a press can answer it, else `terminal`.

| Question | On the phone |
| --- | --- |
| It has an open record in the folder of the requests | Choices and own words, also before the question is in the session file. The question hook of the tenantext kit writes such records |
| No open record, but the chat page takes an answer | Choices only, and only for a program that takes keys, so never for Pi. `tenant.hc-chat` types them into the terminal, and checks the screen before each key |
| No open record, and the agent did not write the question into its session file yet | Only in the terminal. Some programs write it only after the answer |
| A permission, a login, and a chat that is a guess | Only in the terminal |

This is for a question without an open record: when the terminal does not show it as it opened, for example because the cursor moved, the press ends as `refused` with `not_taken`. No answer key went out, only at most a key that scrolls the terminal down, and you can press again.

Limit for a question without an open record, also on the chat page: when somebody moves the cursor in that terminal between the check of the screen and the key, the key can choose something else. A question with an open record needs no key, so it does not have this limit.

## The pages of a chat and a terminal

`desk` has `pages.chat` and `pages.terminal`. Put the `address` of a question or an agent in place of `{address}`, as it is: `t7`, or `laptop/t7`. The result is a path on the Pi, for a browser that is signed in as an owner. The terminal page needs the plugin `tenant.hc-terminal`; the desk does not check that it is on.
