# Phone desk

Serves the version 1 HTTP contract for the phone app under `/x/tenant.phone-desk/v1`, for owners of this Pi only.

## Routes

- `GET /x/tenant.phone-desk/v1/desk?since=<cursor>&hold=<seconds>`: returns the full open questions, recent ended questions, presses of the caller's sign-in, and up to 30 agents from `tenant.hc-agents`. Holds until a change or the requested hold time (at most 600 s), with at most 4 held requests per sign-in, and checks the sign-in again right before answering.
- `POST /x/tenant.phone-desk/v1/press`: stores a press in SQLite before returning `taken`, then delivers presses for each question one after the other and recovers open presses after a restart.
