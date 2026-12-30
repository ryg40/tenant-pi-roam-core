# Work on the chat

This page says how you check the plugin, and what you must change together. The program that reads the terminals has its own page, [The chat engine](engine.md).

## Check and install it

`docs/branches.md` of the repository, "Local plugins", has the commands to check the plugin and to install it. `npm test` runs three kinds of tests:

- The server, against `test/stand-in-bridge.mjs`.
- The engine, with a scripted `hc` (`test/stand-in-hc.mjs`).
- The page.

## The two editions

The core edition has no part for a program other than Pi. There, a file with `.core.` in its name takes the place of the file without it, for example `harnesses.core.ts` that of `harnesses.ts`. The lists are in `scripts/editions/core.txt` of the repository. `HARNESSES.md`, which only the full edition has, says what the other parts do.

So a new page in `docs/` names no program that the core does not have.

## Change these together

- `pop-out.tsx`, `pop-out.module.css`, and `servr-address.ts` are the same files in `servr`, `artifacts`, `configuratr`, `memory`, and `hc-chat`. No test compares them. Only the value `publicOrigin` may leave the configuration of servr.
- `box-contract.ts`, `coordinator-contract.ts`, `picture-tool.ts`, and the objects in `own.ts` have copies in [the plugins that use them](for-plugins.md).
- `useTerminalPath` in `route.ts` is the only place that knows the address of a page of `tenant.hc-terminal`.

## The look

- The colors come from the page `/chat` of servr, in light and dark. Update them from `packages/servr/server/web/theme.css` when servr changes.
- The page Commandr is light also on a dark device. It is dark only with the Theme "Dark". `light-page.module.css` gives the light values to the controls of Pi. A chat in a pane of `tenant.hc-window` follows the window.
- The form of the chat follows [T3 Code](https://github.com/pingdotgg/t3code): only the measures come from there, no code. `look.module.css` holds them. The card of a question or a permission keeps the look of servr (`request-card.module.css`).
- Container queries in the CSS decide between one part and two, at `45rem`. So a change of the width keeps the typed text, the place in the chat, and an upload.

## The storage

The draft, the messages, and the answers use `localStorage` directly (`chat-store.ts`). This is an exception to the rule of Pi Roam that the state of a browser is a page slot (`apps/roam/docs/page.md`). All tabs must have the same text at each moment, and a page slot is a copy for each page.

- Each message has a record of its own. Its answer changes only that record, never a text that somebody typed since.
- Two views of one chat on a page share the draft, the picture, the choices for a question, and the state of the last message. Each has its own place in the chat.
- Only `hc` says that a terminal ended, and only for a text that was there before the page asked. A machine that gives no terminal at all proves nothing (`ended.ts`).
