## [Unreleased]

### Added

- Other plugins of the same Pi can read the initiatives, workstreams and issues of Travelr (contract `work`).
- Travelr and Walkr have the button "Open in the browser": it opens the same repository, initiative or Walkr session on
  servr's own address. It needs `publicOrigin` with an https address in servr's configuration; without one there is no
  button.
- Walkr publishes its waiting session count to `tenant.hc-window` (`page-counts`) for the right rail, clearing the key at
  zero, after a failed read, while offline, or on unmount.
- Walkr sends `WALKR · WAITING` arrival toasts to `tenant.toasts` from `WalkrWaiting` with the session title, repository,
  and "Open" link (at most 3 per read; suppressed on the first full read, after a failed or incomplete read including an
  unreadable archive folder, for restored or transiently omitted sessions, on a machine's first full read after leaving,
  while Walkr's active list is visible, or while the tab is hidden; a session seen as not waiting on a full read toasts
  again when it waits again).
- Walkr renders send feedback in a bottom-left result toast outside the iframe ("Working…", "Answer sent" / "Request
  sent" for `expand`, dropped if landing while hidden or folded; "Not confirmed" on lost replies or missing receipts;
  refusals without "Retry" on `already-submitted`, `STALE_ROUND`, or `ACTION_CONFLICT`) via a per-person `WalkrResult`
  slot. Unsettled POST promises stay on the host per person so remounting joins without writing before the reply or
  resending. The frame reports the open session (kept across list switches) and any next stored pending request;
  open-session "Not confirmed" has no "Close", open failures are keyed per `(sessionId, actionId)` with open-session
  priority, and no success covers them.

### Changed

- The core has the plugin built in. The pages have an entry only when there is a servr: a program, a kit that a
  profile of Pi names, a setting, or another computer.
- Travelr and Walkr are light also on a dark device, as in servr, with the notices that Pi draws on them. They are dark only
  with the Theme "Dark". A theme that you picked in Walkr's own menu stays.
- Travelr now renders servr's own compiled Svelte Travelr pages inside a shadow root (`travelr-ui/travelr-ui.js`),
  including the overview, Activity chronicle (earlier sessions loaded 50 at a press), initiative and path tree
  inspector, stale issues and drafts panel, all repositories page (`~repos`), and repository horizon and stage matrix.
  The first view (summary, stale issues, drafts, and lead initiative tree) arrives in one hold answer, Back to the
  overview restores the mounted view and its scroll place without a new read, relative time words tick only their own
  text nodes while the tab is visible, unchanged polls skip sending state to the page, and old search/filter code,
  slots, messages and routes were removed.
- Walkr now runs Walkr's real bundled page inside a same-origin iframe (`walkr-ui/walkr-ui.mjs`, built with
  `walkr-ui/build.mjs` as code-split ES modules with lazy `feedback.js` and `compare-a2ui.js`, served `immutable` with
  Brotli compression), adding Pickr, the Renderer switch (Current / A2UI), Splice, permanent Delete, and fitted frames.
  HTML options render via `srcdoc` from the currently drawn view with `withKnownElements` (preserving custom elements
  and neutralizing links). API traffic uses the owner-only `WalkrBridge.pass`
  bridge over a reusable idle-closed Python worker with protocol checking, single-request session switching, parallel
  archive reads, per-person browser storage, per-`(sessionId, actionId)` pending tracking, 300 ms debounced Compare,
  Feedback, and Splice drafts (flushed on switch, submit, hidden, `pagehide`, and unmount), hidden-tab polling pause
  (including the title-bar waiting count), host theme fallback (`torch-light` / `torch-dark`), Pi Roam route sync, and a
  per-person "Not in Walkr" strip (also recovering legacy `CompareDraft` / `FeedbackDraft` slots).
- On a wide screen the links in the title bar open the pages beside a coordinator, when `tenant.hc-window` is there. They
  say which page shows.
- The parts of the stage bar in Travelr differ by lightness too, in light and in dark mode.
- The pause between reads grows after failed reads. Walkr's server starts in the state folder of servr.

### Removed

- Removed Pi Roam's duplicate Walkr views (`compare-view.tsx`, `feedback-view.tsx`, `content.tsx`, `session-parts.tsx`,
  `walkr-list.tsx`), the server-side Walkr session list/view/post/holds endpoints, the one-shot option copy route, and
  unused Walkr styles and message keys.

### Fixed

- A link in the title bar is no longer marked while its page is hidden beside a terminal.
- What the owner typed stays until Walkr holds exactly that text, also when it was typed while an answer was on its way
  or when another answer was there first.
- A page of an option can connect to no other computer: it keeps only the elements of a list, and its links lead nowhere.
- The pages of a closed round load when the round opens, so none of a long session stays empty.
- The page names the cause after an update of servr or at a time limit, and no longer blames the data.
- The link to Walkr shows "?" when no one knows how many sessions wait, also while the page has no connection to Pi.

## [0.1.0]

### Added

- First version: Travelr of servr to read, with a search and an address for each repository and initiative; the sessions
  of Walkr with their archive; and answers to Compare and Feedback sessions through Walkr's own server.
- The number of the sessions that wait, at the link to Walkr in the title bar.
