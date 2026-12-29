# Phone desk

Serves the version 1 HTTP contract for the phone app under `/x/tenant.phone-desk/v1` (for owners of this Pi only), plus public capability and Android sign-in link routes.

## Routes

- `GET /x/tenant.phone-desk/info`: public JSON response `{ "desk": "pi-roam-phone-desk", "v": 1 }` (`Cache-Control: no-store`), naming the phone desk of Pi Roam and its wire version, and nothing about the owner, the Pi, or its state.
- `GET /x/tenant.phone-desk/v1/desk?since=<cursor>&hold=<seconds>`: returns the full open questions, recent ended questions, presses of the caller's sign-in, and up to 200 agents from `tenant.hc-agents` with `role`, `spaceId`, `lead`, and space names enriched from `tenant.hc-window` when installed (an agent without `spaceId` keeps its whole label, `<space> / <tab>`; Commandr, waiting agents, and coordinators are prioritized over idle non-coordinators; `agentsTotal` counts all). Holds until a change or the requested hold time (at most 600 s), with at most 4 held requests per sign-in, and checks the sign-in again right before answering.
- `POST /x/tenant.phone-desk/v1/press`: stores a press in SQLite before returning `taken`, then delivers presses for each question one after the other and recovers open presses after a restart.
- `GET /x/tenant.phone-desk/v1/chats`, `GET .../chat` and `POST .../act`: the chats of Commandr and the coordinators, from `tenant.hc-chat`. [CHATS.md](CHATS.md) is their contract.
- `GET /_pi-roam/sign-in/link/`: on an Android phone, the page of a sign-in link asks first where to use the link: **Open in the Pi Roam app** or **Sign in in this browser**. The page itself does not use the link. Every other browser gets the page of `pi.sign-in`, unchanged. The secret goes only to the package `dev.tenant.roam`.
