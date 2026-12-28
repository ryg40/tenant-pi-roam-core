# Artifactr

`tenant.artifacts` shows two things of servr in Pi Roam, for the owners of the Pi only:

- **Pages:** servr's own Artifactr page, compiled into a shadow root (`servr-ui/artifactr-ui.js`). Live and archived
  lists, list and gallery views, thumbnails, filter (`repo:<name>` and words), "New only", repo picker, sort, group by
  repo, paging, Preview & details (side pane on wide screens, dialog in narrow panels and phones), Download, and single
  or bulk Archive, Restore, Mark as seen, Undo and Delete. Action results appear in a bottom-left toast (Undo for
  Archive/Restore, no Undo for Delete, Retry on failures, with failures staying open until closed, retried or settled),
  while the bottom dock holds the selection controls. Opening a page shows it in Pi Roam's own isolated viewer
  (`~page/<slug>`).
- **Walkr:** the Walkr sessions that wait for the owner, with title, repo, kind and age. Read only: `tenant.servr`
  shows and answers them. When `tenant.servr` is installed, the Walkr tab here is hidden.

servr does not have to run. The page opens from "Artifactr" in the title bar, with the number of pages that you have not
opened yet. On a wide screen with the plugin `tenant.hc-window`, the link opens the page beside a coordinator, else on its
own. A person who is not an owner gets no link, no count, no list and no content.

**The page is light (servr's Torch Light), also on a dark device.** It is dark (Torch Dark) only when you choose the Theme
"Dark" in the preferences of Pi. The parts that Pi draws are light too: one stored page with its buttons, the list of Walkr
sessions, and the notices. They have the colours of `tenant.torch-light` while its Light colours is `Torch`, else Pi's own
light ones (`light-page.module.css`). A stored HTML page keeps its own colours.

Your current filter, sort, view and page are kept in a page slot while you open a page or visit another screen.

## Beside the coordinator

**Shift and a click on a stored page opens it beside the coordinator**, in the window of `tenant.hc-window`. Shift+Enter on
the link does the same. The button with two columns over an opened page is the way without the Shift key.

- The page fills the part right of the coordinator, below one line with its title, "Back to the list", "Open in a new tab"
  and "Close". The frame, its `sandbox` and the button "Run its scripts" are those of the page on its own.
- The other views of the tab are hidden on this screen only (README of `hc-window`, "An artifact beside the coordinator").
- On a phone, on a narrow window and without `tenant.hc-window` there is no such button, and Shift and a click opens the
  page on its own. Without a coordinator the window does the same.
- Ctrl+click, Cmd+click and middle click stay the browser's and open the page in a new tab.
- In a narrow panel (860 px or less), servr's Preview & details dialog and Delete confirmation stay inside the panel
  rather than covering the coordinator beside it, and Escape closes them.

`split-page.ts` is the contract of the component that the window draws. `tenant.hc-window` has a copy (`stored-page.ts`):
change both together.

## The count and toasts

**The number at the link is the badge of servr.** The rows of the pages that count show "NEW". The rule is servr's: a
page that is not archived, is newer than servr's file of marks, and was not opened yet. The Python program
(`servr-store.ts`) imports servr's own `servr_server` and `band_counts` modules on the computer that holds the store.

- **Right-rail badge:** the link publishes the same unopened count (with a spoken label) to the shared `tenant.hc-window`
  `page-counts` slot without reading the store again. At 0, when unknown, or when the plugin goes away, it removes its
  key.
- **Arrival toasts:** the same `UnopenedPages` remote carries up to 3 newly arrived live pages (slug, title, repository)
  from each full store read, without sending the full page list to every page. On every page of Pi Roam, the link sends
  `"ARTIFACTR · NEW"` toasts to the `tenant.toasts` `items` slot with the title, repository and an `"Open"` link to
  `~page/<slug>`. Known slugs are only added until a failed read resets them (so a page left out of one read is not
  announced as new when it returns). Nothing fires on the first full read, for pages restored from the archive, on the
  first full read after a failed read or plugin start, while the live Artifactr list element is visible (opening a stored
  page beside the coordinator hides it and allows toasts), or in a hidden browser tab (what arrived while hidden gives
  no late toast). At most 3 toasts fire per read, each slug once.
- **Result toasts:** Archive, Restore, Delete and Mark as seen share one host-scoped result state (`ListResult`, outside
  the list component) holding at most one outcome per action, rendered in one bottom-left box (`ResultToast.svelte`,
  styled as servr's `cfm-toast` with 400 ms `transform`/`opacity` entry and exit motion, fade-only under
  `prefers-reduced-motion`, and buttons disabled via `inert` immediately on close). Each outcome has its own row with
  its own `"Retry"` and `"Undo"`; `"Close"` (or `Escape` while focus is inside the toast) closes all. Writes join their
  action's open outcome page by page (new successes join `done` and leave failures; new failures replace the older entry
  for that page; other pages and other actions' open failures stay). When the last failure of an action settles, it
  becomes a success over all its pages with one `"Undo"` for the pages moved by our write (never for read-confirmed
  pages, Delete, or Mark as seen). A successful reverse action removes its pages from the opposite action's `done`
  (including pages that Retry found in place); a refused or lost Undo stands beside it as its own outcome, and a lost
  Undo takes `"Undo"` away for that page. While any write, Undo or Retry check runs, `"Working…"` shows while keeping
  open failures visible and clearing prior pure successes. Pure successes auto-close via a CSS animation paused on
  `:hover` and `:focus-within` (8 seconds with `"Undo"`, 6 seconds without, also ending under reduced motion). Lost
  answers (`UNKNOWN`) read `"Not confirmed: ..."` apart from refusals; on Retry, a fresh read confirms only lost answers
  that the list explicitly shows in place (Archive/Restore on the other side with a new move id; Mark as seen present in
  the list and no longer unopened) without resending, sends every unchanged page (Delete confirms only those pages), and
  keeps changed or omitted pages open with a note that stays after the others answer (Delete is never confirmed by an
  omission and refusals stay refusals). Pressing `"Close"` during a Retry check cancels it so nothing is sent. Open failures and
  in-flight writes outlive opening a page, visiting another screen, or switching between Live and Archived; unseen pure
  successes are dropped. The bottom dock keeps selection controls and selection notes.

- servr keeps the marks for each sign-in name, and Pi Roam does not know that name. servr has one owner, so a page counts
  as opened when any name in the file opened it.
- **A page that you open here counts as opened in servr too, but not an archived one.** After its content and viewer
  address are ready, the plugin queues a background mark for each name in the marks file (or for servr's default user
  when the file has no names yet), with servr's `seen_write`, in the same queue as list reads and changes. Because they
  share one queue, a change (such as Archive) right after opening a "NEW" page waits for that mark to finish. When the
  marks file is absent or cannot be read, it writes nothing (and never recreates an empty marks file), answers a
  refusal, and "NEW" stays; the log of the Pi says why. With more than one sign-in name in the file, each name is
  written in turn: if a write fails after the first name, the call still answers a refusal while the earlier name's mark
  remains in the file, so "NEW" clears on the next read. Downloading a page never marks it as opened.
- The store list and the count are read together each 60 seconds while a page of an owner holds the link, with one read
  for all. Opening the list shows the last known list at once and reads the store anew when the last real read is older
  than 2 seconds (as servr's `STATE_SECONDS`); while visible, periodic polls check at most once every 15 seconds (also
  while the store does not answer). One freshness gate on the server decides this: "open" counts from the last good
  read, and "poll" from the last attempt. After a failed read or without a connection, the link shows `?` and no old
  number. A store folder that is not there counts as empty; one that cannot be read is a failed read.
- Before servr created its marks file (`artifactr-seen.json`), there is no count and no error.
- When servr's server writes the file at the same moment, one of the two marks can get lost: its lock holds only inside
  that server. The file itself stays whole, as each write replaces it in one step. The plugin reads the file again 0.2
  seconds after its mark, and marks the page again when the mark is gone, three times at most. A mark that servr made at
  that moment can still get lost: that page shows as "NEW" until you open it again.

## Configuration

Nothing is necessary when `servr` or `artifactr` from tenant-pi is in `PATH` or `~/.local/bin` on the computer that holds
the store (a link or short launcher script pointing into servr's folder works too). The plugin walks up from that program
to find `server/servr_server.py`. For another location on this Pi's machine, set the path in `tenant.artifacts.json` in
the Pi's config folder (`pi-roam paths` names it):

```json
{ "artifactr": "/path/to/artifactr" }
```

Which computer holds the store is the key `remote` in artifactr's own configuration (`tenant-servr/config.json`). The
plugin reads it anew for each call and has no setting for it. With `remote`, the Pi's user needs an `ssh` that connects
without a question, and `servr` or `artifactr` must be in `PATH` or `~/.local/bin` on that remote computer.

## How it reads and writes

| What | How |
| --- | --- |
| List, count, thumbnails, archive, restore, delete, mark as seen/opened | A small Python program (`servr-store.ts`) over stdin that imports servr's `servr_server` module on the store computer |
| Filter, sort, group and paging | `servr-page.ts` on the page, matching `artifactr_page` in `servr_server.py` |
| Content of a page and downloads | The `source` file of the slug in artifactr's store, read by `reader.ts` over stdin |
| Walkr sessions | The start of each `session.json` below `~/.local/.walkr`, with `reader.ts` |

- No shell on this computer takes part, and no title or page text ever reaches a shell. Arguments to `servr-store.ts` are
  JSON in base64url; every slug is checked against artifactr's form and must be in the current list before any program
  runs.
- Every Archive, Restore, Mark as seen and Delete sends the `version` and `moveId` that the reader saw, and servr's store
  refuses the change (`CHANGED`, `ARCHIVED`, `NOT_ARCHIVED`, `NOT_FOUND`, `REPLACE_INTERRUPTED`) if the page changed
  meanwhile. Bulk actions are sent in batches (up to 50 items per store call) so archiving or marking many items runs one
  SSH call instead of one per item. Delete is accepted only for archived pages, after confirmation.
- Limits: 10 MiB for an HTML page and for any download (artifactr's own limit), 1 MiB for drawing a Markdown page in the
  viewer, 16 MiB for a list or batch of thumbnails (at most 15 thumbnails per request, cached on the server by slug and
  thumbnail key with a 60-item LRU cap; the browser keeps only the shown page's thumbnails), 30 s per program call. At
  most 4 contents are read at a time, shared by all who open the same page, with an 8-page / 16 MiB version-keyed cache
  on the server so switching "Run its scripts" or downloading an opened page reads nothing anew. The newest page past
  the 4 waits for a place; one that waited before it says that too many are being read.
- Downloads are served once per request on `/x/tenant.artifacts/file/<id>` with `Content-Type: application/octet-stream`
  and `Content-Disposition: attachment`, for owners only.
- The list loads no page content. Only the page that you open (or download) is read; opening an unopened page reads its
  content first and then marks it opened in the background. When a list page is shown, its up to 15 thumbnails are asked
  for at once in one call; absent or failed thumbnails are not cached and are asked again at the next list or reconnect.
- When a read fails after an earlier read, the last list stays visible with a warning banner and "Try again". When there
  is no list yet, the reason shows instead of an empty list. If a page is replaced in the store while open in the viewer,
  the viewer keeps the shown version, disables Archive and "Run its scripts", and offers "Show the new version" (which
  starts again without scripts). "Open again" refreshes the list first and opens the newest version with scripts off
  without clearing the shown content before the new one arrives; an initial open refused as changed does the same once.
  An interrupted replacement refuses opening and names the shell repair command.

## Stored HTML is not trusted

A stored page can hold scripts of anyone. HTML shows at once, without its scripts. "Run its scripts" loads the page
again with `allow-scripts`, for this showing only. In both cases the page has an origin of its own (`null`) and reaches
nothing of Pi Roam. The frame's `sandbox` and the policy of the answer say the same.

**Without scripts, a page connects to no other computer by itself.** The policy stops loads and requests, but Chrome 152
connects before it asks the policy, for example at `<link rel="preconnect">` or `<iframe src>`. So the plugin keeps only
the elements that it knows (`known-elements.ts`) and makes each other one an element that does nothing. A page in
`srcdoc` goes through the same rule. An `<iframe src>` stays empty, and so does a `srcdoc` inside a `srcdoc`, or one that
brings the `srcdoc` text of the whole page over 8 MB: else one page could stop the Pi.

**A press on a web link opens a new tab.** Only an address that the plugin read as `http://` or `https://` opens, as
written in the page. That tab gets no address of the Pi and no way back to the page, but the other site sees the press
as any site does: the time and your network address. With a mouse, the browser shows the address before the press; a
phone does not. A link can also lie unseen over the page, so any press on the page can open a tab.

A link within the page works, also in a `srcdoc` page. Opened in a new tab, it shows an error: the frame's address is for
the frame only. Every other link (relative, `mailto:`, `file:`) does nothing.

The frame's address is made only for an owner. It holds a token of its own, so who has the whole address needs no
sign-in. It is good for one load and for 60 seconds.

The route answers only a frame: a request whose `Sec-Fetch-Dest` header is not `iframe` gets 403. In a tab of its own, a
page could go to another site with its content in the address. A request without the header gets 403 too: browsers send
it to loopback and https addresses, and a Pi is opened at one of these. With an old browser that does not send it
(Safari before 16.4), or a proxy that removes it, stored HTML does not show; Markdown does.

| | servr | `pi.html-widgets` | this plugin |
| --- | --- | --- | --- |
| `allow-same-origin` | no | no | no |
| Scripts | at once | at once | after a button |
| Loads and requests from the page | open | https | none (`default-src 'none'`) |
| WebRTC from the page | open | open | open |
| Forms, downloads | yes | no | no |
| Web links | open | no | a new tab without scripts, nothing with scripts |
| `alert` and other dialogs | yes | yes | no |

**A script in a stored page can still send data away, so scripts run only after the button.** The policy stops loads and
requests, not WebRTC, and Chrome 152 has no working rule for that. Such a script can send the page's own text and the
network address of the reader, and the reader sees nothing. It has nothing of Pi Roam or of another stored page to send.

The cost of the policy: a stored page that loads a script, a style or a font from the network shows without it, and
after "Run its scripts" a link to another site does nothing. A page that navigates itself loses its frame, and "Open
again" brings it back.

Markdown is drawn by the Pi's own renderer. HTML in it stays text, and a `javascript:` link is no link.

## Differences from servr and from Herdr

- A slug that starts with `-` (possible in a store with old uploads) shows in the list but does not open, change or load
  a thumbnail.
- The viewer of one page is Pi Roam's own isolated viewer with "Run its scripts", not servr's `/v/<slug>`.
- Over `remote` (SSH), bulk actions send up to 50 items in one SSH call (about 0.6 s per batch).
- When `tenant.servr` is absent, the "Pages" and "Walkr" links sit in the list's own first row using servr's tokens.
- The Walkr panel of Herdr checks the checksum and the file mode of a Feedback session. This plugin checks the schema,
  the version, the id and the status, and shows the row without them.
- The plugin reads the Walkr sessions of this computer and of artifactr's `remote`. When one of the two reads fails, the
  Walkr list says so and does not show the other half as the whole.
- No upload and no new title: use `artifactr`.

## The Walkr page itself

This plugin only lists the sessions that wait. The plugin `tenant.servr` shows a session in Pi Roam and takes your
answer: open its page "Walkr" from the title bar. The row here shows servr's own address of Walkr. It is a loopback
address (`127.0.0.1`) of the computer that holds the session, so it opens only in a browser there.

## Rebuilding `servr-ui/artifactr-ui.js`

`servr-ui/artifactr-ui.js` is generated from servr's Svelte page (`packages/servr/app/src/lib/artifactr/`), styles
(`app.css`, `artifactr.css`, `server/web/theme.css`), and the stand-ins in `servr-ui/src/`.

After a change to servr's Artifactr UI, rebuild and verify the bundle from `plugins-local/artifacts/`:

```sh
node servr-ui/build.mjs /path/to/tenant-pi/packages/servr
node servr-ui/build.mjs /path/to/tenant-pi/packages/servr --check
```

Prerequisites: `npm ci` in `/path/to/tenant-pi/packages/servr/app` (for Svelte's compiler) and at the root of this
repository (for esbuild). `build.mjs` patches exact snippets of servr's source and fails loudly if servr changed one of
them; `--check` verifies that `servr-ui/artifactr-ui.js` matches the given servr checkout without writing.

## Development

`package.json` names no local release, and there is no `biome.json`: the linter at the root of this repository refuses a
second root configuration. Run `sh plugins-local/check.sh artifacts <release folder>` from the repository root, or copy
the folder out of the repository, add `{ "root": true, "extends": ["@earendil-works/pi-roam/biome.plugin.json"] }` as
`biome.json`, install Pi Roam there, then run `npm run check` and `npm test`. The tests use a stand-in store and never the
real one.
