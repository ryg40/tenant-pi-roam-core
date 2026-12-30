# Travelr and Walkr

`tenant.servr` shows two pages of servr in Pi Roam, for the owners of the Pi only:

- **Travelr:** servr's own Travelr pages compiled into a shadow root (`travelr-ui/travelr-ui.js`): the overview with
  Activity chronicle (earlier sessions loaded 50 at a press), stale issues and read-only drafts, initiative and path
  tree inspector, all repositories page, and each repository's horizon and stage matrix. Read only.
- **Walkr:** Walkr's own bundled page running inside a same-origin frame (`walkr-ui/walkr-ui.mjs`), including the
  session list, archive, Compare, Feedback, Pickr (marks on parts of an option), the Renderer switch (Current / A2UI),
  Splice, Delete, and fitted frames.

Two links in the title bar open the pages: beside a coordinator in the window of `tenant.hc-window`, when that plugin is
there and the screen is wide, else on their own.

**Both pages are light (servr's Torch Light), also on a dark device.** They are dark only when you choose the Theme "Dark" in
the preferences of Pi. One exception: a theme that you pick in Walkr's own menu wins for what Walkr draws. The notices
that Pi draws are light too: in the colours of `tenant.torch-light` while its Light colours is `Torch`, else in Pi's own
light ones (`light-page.module.css`).

The link to Walkr shows how many sessions wait, or "?" when the last read of that number failed or the page has no
connection to Pi. It shows no number when none waits, and also when Walkr is not on the computer that holds the data.
The same read also publishes the waiting count to `tenant.hc-window` (`page-counts`, cleared at zero, on failure, or
while offline) and sends `WALKR · WAITING` arrival toasts to `tenant.toasts` (title, repository, and "Open" to that
session, at most 3 per read). Arrival toasts never fire on the first full read, after a failed or incomplete read
(including an unreadable archive folder), for sessions restored from the archive or transiently omitted, on a machine's
first full read after leaving, while Walkr's active list is visible, or while the tab is hidden; a session that was
answered and later waits again fires a toast again once a full read saw it as not waiting. A person who is not an owner
gets no link and no data.

| Address | Shows |
| --- | --- |
| `/?app=tenant.servr.travelr` | Travelr overview |
| `/-/~repos?app=tenant.servr.travelr` | all repositories |
| `/-/~repo/<name>?app=tenant.servr.travelr` | one repository (horizon and stage matrix) |
| `/-/~initiative/<id>?app=tenant.servr.travelr` | one initiative with its path tree |
| `/?app=tenant.servr.walkr` | the Walkr sessions |
| `/-/~archive?app=tenant.servr.walkr` | the Walkr archive |
| `/-/~session/<id>?app=tenant.servr.walkr` | one Walkr session |

## Open in the browser

**The button with the globe, "Open in the browser", opens the same page on servr's own address.** It is at the top right
of the page, and in the head of the panel when the page shows beside the terminals. It is a plain link, so the desktop
apps give it to the browser of the system. The link has no token and no session of Pi: servr asks for its own sign-in.

| Here | On servr |
| --- | --- |
| Travelr: overview, all repositories, a repository, an initiative | `/travelr`, `/travelr/repos`, `/travelr/repos/<name>`, `/travelr/initiatives/<id>` |
| the Walkr sessions, and the archive (it has no address on servr) | `/walkr` |
| one Walkr session | `/walkr#<id>` |

The address is `publicOrigin` in servr's configuration (`tenant-servr/config.json` in the configuration folder) of the
computer that holds the data. Only this one value leaves the file. Without one, or when it is not an https origin, there
is no button.

**servr refuses `/walkr` when a page of another site opens it** ("The browser marks this request as one from another
site"). So the button for Walkr works from the desktop apps, but not from Pi Roam in a tab of a browser: there servr shows
that text. There, press "Open the Walkr page" and choose the session in Walkr's list.

The addresses of all repositories, of a repository and of an initiative need Travelr's app page on servr (`travelr` in
`appPages` of servr's configuration).

`pop-out.tsx`, `pop-out.module.css` and `servr-address.ts` are the same files in `servr`, `artifacts`, `configuratr`,
`memory` and `hc-chat`: change all of them together. No test compares them.

## Setup

Install the folder with `pi-roam plugin install <folder>`. The Pi reads it in place and needs no restart.

No setting is necessary when the command `servr` works for the user that runs the Pi: the plugin finds servr's folder from
it, in `PATH` or in `~/.local/bin`. For another place, set the folder in `tenant.servr.json` in the Pi's config folder
(`pi-roam paths` names it). It is a folder of the computer that holds the data:

```json
{ "servr": "/path/to/packages/servr" }
```

The next read uses a change of this file.

Which computer holds the data is the key `remote` in servr's own configuration. The plugin reads it anew for each call
and has no setting for it. With `remote`:

- The Pi's user needs an `ssh` that connects without a question.
- The other computer needs `python3`, and the command `servr` in `PATH` or in `~/.local/bin`.

servr's server does not have to run. Walkr needs its Node.js there, as for its own commands.

## How Travelr reads

One Python program (`bridge.ts`) goes over standard input to `python3` on the computer that holds the data. It loads
servr's own modules there (`travelr_page.py`), writes nothing to disk, and uses the revision the Pi already holds.

| What | Read again while a page shows it |
| --- | --- |
| Travelr | each 60 s |
| Walkr list / session (inside Walkr's frame) | each 15 s (paused while hidden) |
| The count at the link | each 60 s while tab is visible (reread after each successful non-`seen` Walkr POST) |

- Another plugin can hold the local contract `work` (`work.ts`): the initiatives, their workstreams and the issues of each.
  While one holds it, Travelr is read as for a page.
- All pages of all owners share one Travelr read. When the built answer did not change, `bridge.ts` answers `same`
  without sending the model again, and `TravelrOverview` sends no state update while healthy.
- The browser gets the whole first view of Travelr in one hold answer (`summary`, stale issues, proposed updates, and
  the lead initiative path tree), while earlier sessions (50 per page by cursor), repository cards and other initiative
  trees are read on demand and cached for the current snapshot.
- When a read fails, the last data stays, with its time, the reason and "Try again". The pause doubles with each failed
  read in a row, up to 2 minutes. A file of another `schemaVersion` does not show: the page names the version.
- Limits: 50 s for the program, 65 s for a call.

## How Walkr works

Walkr's page is compiled from `packages/walkr/src/` into `walkr-ui/walkr-ui.mjs` (`node plugins-local/servr/walkr-ui/build.mjs <packages/walkr>`)
as code-split ES modules (`app.js` + shared chunk on open; `feedback.js`, `compare-a2ui.js`, and `feedback.css` loaded
only when Feedback or the A2UI renderer opens). It runs inside a same-origin iframe served at
`/x/tenant.servr/walkr/page/<digest>/`:

- **Public code only:** the HTML document holds no title, token, or session, answers only `Sec-Fetch-Dest: iframe`, and
  sets `default-src 'none'; script-src <own>; style-src <own> 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`
  plus `frame-ancestors` / `X-Frame-Options`. Static JS and CSS under the digest are `immutable` and Brotli-compressed
  when accepted (`Vary: Accept-Encoding`).
- **Owner-only API bridge (`WalkrBridge.pass`):** Walkr's page calls a host function placed on its `<iframe>` element
  before `src` is set. Only `GET` and `POST` under `/_walkr/(compare|feedback)/api/…` pass through, checked against
  servr's `walkr_front.listed`. `walkr.ts` reuses one idle-closed (60 s) Python bridge worker (reloading `walkr_front`
  per request so protocol and allow-list changes apply immediately) so opening, switching, polling, and submitting do
  not spawn a fresh Python/SSH process per call. Walkr's address, port, and page token stay in the bridge and server
  memory; error messages are masked without altering 200 `contentSha256` hashes.
- **Single-shot writes & sizes:** a `POST` goes out once after proving the token via `/_walkr/compare/api/history` (so
  unreadable records can still be archived or deleted), refuses immediately when offline/detached, and never retries
  automatically (including if the bridge worker drops mid-POST). Request bodies cap at 512 KiB; `GET` answers cap at
  12 MiB; `POST` answers cap at 13 MiB (returning a short confirmation with Walkr's `result` and `sessionId` if an
  accepted POST answer grew past 13 MiB). First-send-only refusals before sending return Walkr's `NOT_SAVED`; retries
  reject so Walkr keeps the request for retry with the same `actionId`.
- **Protocol check:** the bundle carries Walkr's `SERVER_PROTOCOL`. The bridge compares it against `walkr_front.PROTOCOL`
  before every `GET` and `POST`; a mismatch shows a banner naming both numbers and how to rebuild.
- **Untrusted HTML options (`srcdoc`):** HTML options, previews, overviews, next rounds, earlier rounds, and relay proofs
  are resolved from the view currently drawn by Walkr (`walkr-ui/src/show-page.ts`) and assigned to `srcdoc` after
  `withKnownElements` (`known-elements.ts`), preserving custom elements (`<my-card>`) and neutralizing links with empty
  `javascript:`. Walkr's `sandbox` values stay intact, and both frame checks accept `about:srcdoc`.
- **Answer results:** send status renders in a bottom-left result toast (`WalkrResultToast`, backed by the per-person
  `WalkrResult` page slot outside the iframe): "Working…", "Answer sent" ("Request sent" for `expand`, auto-dismissed
  after 6 s via CSS animation, dropped when landing while hidden or folded), "Not confirmed" on lost replies or missing
  receipts (keeping `pending` and "Retry" with the same request and `actionId`), and refusals (no "Retry" on
  `already-submitted`, `STALE_ROUND`, or `ACTION_CONFLICT`). The host keeps unsettled POST promises per person by
  `actionId` outside the iframe: returning joins the same promise without writing before the reply and settles drafts,
  the strip, and the toast through `compare-flow.ts` (after a reload, "Not confirmed" stays with "Retry"). The frame
  alone reports the open session (including across Archived/Sessions list switches): its "Not confirmed" has no "Close"
  until settled, and settling one `pending` surfaces any next stored request for that session before a success shows.
  Open failures are kept per `(sessionId, actionId)` with open-session priority and are never covered by a success.
- **Address, theme, storage, and drafts:**
  - Walkr's `address()` and `hashchange` are silenced; the end of each draw syncs `(archiveView, selected)` back to Pi
    Roam's route (replacing history when Walkr leaves a deleted or missing session).
  - The theme is `torch-light`, and `torch-dark` while Pi's Theme is "Dark" (`hostThemeOf`), until the owner picks a theme in Walkr's own menu.
  - All `localStorage` and `sessionStorage` keys are prefixed with the encoded person ID (`roam:walkr:<personId>:`), and
    the frame remounts per person.
  - Pending requests are stored per `(sessionId, actionId)` so switching sessions never locks or clears another
    session's pending request.
  - Compare, Feedback, and Splice drafts debounce writes by 300 ms (Compare capturing `(sessionId, snapshot)` at each edit)
    and flush on session switch, submit/respond, hidden, `pagehide`, and unmount/close. A stored draft is removed only
    after Walkr confirms the save (or after any unheld words are saved to the strip). When browser storage is full or
    blocked, drafts, pending requests, and strip entries stay in memory on screen and Walkr's warning line says so.
    Unheld words after another answer or round change (`walkr-ui/src/reconcile.ts`, including chosen next-round
    suggestions) move to the per-person **Not in Walkr** strip above the frame (Copy / Discard), keeping distinct tabs,
    rounds, and notes beside each other without duplicates; the strip also reads and clears legacy `CompareDraft` /
    `FeedbackDraft` page slots.

## Known differences from standalone servr and Walkr

- Pi Roam's keyboard shortcuts stop while focus is inside the Walkr frame (clicking outside gives them back).
- Walkr's own top bar sits below Pi Roam's title bar, and its texts are Walkr's English texts.
- HTML options without `<!doctype html>` render in standards mode inside `srcdoc`.
- Two tabs editing one session keep the draft of the one that wrote last; an open Pickr editor does not persist unsaved
  text; Splice drafts live for the tab (`sessionStorage`).
- After a lost reply, the bottom-left "Not confirmed" toast keeps a "Retry" button that sends the same request and
  `actionId` again (replacing the old automatic check).
- Travelr remains read only (no change to an issue or to a proposed update, and no search bar).

## Rebuilding the bundles

### Travelr (`travelr-ui/travelr-ui.js`)

`travelr-ui/travelr-ui.js` is generated from servr's Svelte Travelr routes (`packages/servr/app/src/routes/travelr/`),
components and logic (`app/src/lib/travelr/`), styles (`app.css`, `travelr.css`, `server/web/theme.css`), and the
stand-ins in `travelr-ui/src/`.

After a change to servr's Travelr UI, rebuild and verify the bundle from `plugins-local/servr/`:

```sh
node travelr-ui/build.mjs /path/to/tenant-pi/packages/servr
node travelr-ui/build.mjs /path/to/tenant-pi/packages/servr --check
```

Prerequisites: `npm ci` in `/path/to/tenant-pi/packages/servr/app` (for Svelte) and at the root of this repository (for
esbuild).

### Walkr (`walkr-ui/walkr-ui.mjs`)

After changing `packages/walkr`:

```sh
node plugins-local/servr/walkr-ui/build.mjs /path/to/packages/walkr
node plugins-local/servr/walkr-ui/build.mjs /path/to/packages/walkr --check
```

Both builds apply exact-text replacements and stop loudly if an upstream source snippet no longer matches once.
`--check` writes nothing and exits non-zero when the bundle is stale.

## Development

`package.json` names no local release, and there is no `biome.json`: the linter at the root of this repository refuses a
second root configuration. `sh plugins-local/check.sh servr <release folder>` makes a copy with both and runs all checks.
The tests use a stand-in servr (`test/stand-in-servr.ts`) and never a real one.

To test writes against a real Walkr, use an isolated `HOME` with `walkr-compare --here create`.
**Do not test an answer on a real session: the first one is final.**
