## [Unreleased]

### Added

- Right-rail count badge via the shared `tenant.hc-window` `page-counts` slot, published from the title bar link without
  a second read (cleared at 0, when unknown, or when the plugin goes away).
- Arrival toasts (`ARTIFACTR · NEW` with title, repository and "Open" to `~page/<slug>`) sent through `tenant.toasts`
  from `UnopenedPages`, keeping known slugs across transient omissions until a failed read resets them, suppressing the
  first full read, restored archived pages, the first full read after a failure, hidden tabs, and reads while the live
  list element is visible (at most 3 per read, once per slug).
- Bottom-left result toasts on the Artifactr list (`ResultToast.svelte`, host-scoped `ListResult` state, Configuratr
  `cfm-toast` look, 400 ms entry/exit motion with reduced-motion fade and immediate `inert` on close, CSS-timed
  auto-close paused on hover/focus): holds at most one outcome per action in one box (each row with its own `"Retry"`
  and `"Undo"`, `"Close"` closes all), joins writes page by page without wiping open failures or prior Undo targets
  (tracking per-page Undo eligibility so read-confirmed pages never take Undo from write-succeeded ones), keeps refused
  or lost Undo beside the open failure (removing Undo for a page with a lost opposite move while a successful reverse
  removes reversed pages from the opposite action, including read-confirmed ones), shows `"Working…"` during
  actions/Undo/Retry, on Retry confirms only `UNKNOWN` targets explicitly shown by the list (never deletes, never
  refusals), sends unchanged pages even when another page changed (Delete confirming only those pages), and keeps
  changed pages open with a note that stays after the others answer, cancels Retry checks on `"Close"`, and preserves
  open failures and in-flight writes across navigation and Live/Archived switches while dropping unseen successes.
- servr's own Artifactr UI (`servr-ui/artifactr-ui.js`), mounted in a shadow root with Torch Light and Torch Dark
  palettes: list and gallery views, thumbnails, filter (`repo:<name>`, words, "New only", repo picker), sort, group by
  repo, paging, Preview & details pane/dialog, Download, and single or bulk Archive, Restore, Mark as seen, Undo and
  Delete (for archived pages, with confirmation).
- The link shows how many pages the owner has not opened yet, as servr's badge, and their rows show "NEW".
- A page that an owner opens counts as opened in servr too.
- Shift and a click, Shift+Enter or a button opens a stored page beside the coordinator, in place of the other views, when `tenant.hc-window` is there.

### Changed

- The page is light also on a dark device, as in servr, with the parts that Pi draws on it. It is dark only with the Theme "Dark".
- Reads, thumbnails and version-checked writes (`archive`, `restore`, `delete`, `seen`, `opened`) run through servr's
  own `servr_server` module (`servr-store.ts`), replacing the CLI list/archive calls and the old plain list. List reads,
  batched writes (up to 50 items per store call) and background seen marks run in one server queue; opening an unopened
  page reads its content, prepares its address, and then marks it in the background (for each name in the marks file in
  turn, or servr's default user when empty; an absent or unreadable marks file raises an error without recreating an
  empty file and keeps "NEW", while a mid-write failure after the first of several names leaves that name's mark in
  place); downloads use the 10 MiB file limit and never mark seen; a version-keyed server content cache avoids
  re-reading on "Run its scripts" or Download; and the shown page's up to 15 thumbnails are asked for at once and cached
  on the server.
- Opening the viewer tracks the loaded version: if the page is replaced in the store, the viewer keeps the shown content,
  disables Archive and "Run its scripts", and offers "Show the new version" (starting without scripts). "Open again"
  refreshes the list first and opens the newest version with scripts off without blanking the shown content; a first open
  refused as changed retries once after a refresh, and an interrupted replacement shows the shell repair command.
  Archive/Restore in the viewer uses servr's 500 ms repeat guard, and the HTML frame uses a white paper background as
  servr's viewer does so unstyled HTML stays readable in dark mode.
- When `tenant.servr` is absent, the "Pages" and "Walkr" links sit in the list's own first row with servr's palette
  tokens instead of a separate header band.
- The page and its link are named "Artifactr".
- On a wide screen the link opens the page beside a coordinator, when `tenant.hc-window` is there.
- A stored page takes the height of the box that shows it, so it fits beside a terminal.
- A stored HTML page shows at once, without its scripts.
- The scripts of a stored page run only after "Run its scripts".
- Without its scripts, a web link of a stored page opens in a new tab.

### Fixed

- The link in the title bar is no longer marked while the page is hidden beside a terminal.
- The last of many pages that are opened quickly shows, and does not say that too many are being read.
- A stored page without scripts connects to no other computer by itself.
- A page that you open while servr writes its marks no longer stays "New".

## [0.1.0]

### Added

- First version: the stored pages of artifactr with search, archive and restore, each page in a sandboxed frame or as
  Markdown, and the list of the Walkr sessions that wait.
- The title bar link shows its name in the title bar's ⋯.
