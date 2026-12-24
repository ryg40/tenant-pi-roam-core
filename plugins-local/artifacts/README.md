# Artifactr

`tenant.artifacts` shows two things of servr in Pi Roam, for the owners of the Pi only:

- **Pages:** the pages stored with `artifactr`, newest first, with title, repo, date and expiry. A search over title and
  repo, and a switch for the archived pages. Each page has its own address (`~page/<slug>`), its content, and Archive or
  Restore.
- **Walkr:** the Walkr sessions that wait for the owner, with title, repo, kind and age. Read only: `tenant.servr`
  shows and answers them.

servr does not have to run. The page opens from "Artifactr" in the title bar, with the number of pages that you have not
opened yet. On a wide screen with the plugin `tenant.hc-window`, the link opens the page beside a coordinator, else on its
own. A person who is not an owner gets no link, no count, no list and no content.

## Beside the coordinator

**Shift and a click on a stored page opens it beside the coordinator**, in the window of `tenant.hc-window`. Shift+Enter on
the link does the same. The button with two columns, at each row and over an opened page, is the way without the Shift key.

- The page fills the part right of the coordinator, below one line with its title, "Back to the list", "Open in a new tab"
  and "Close". The frame, its `sandbox` and the button "Run its scripts" are those of the page on its own.
- The other views of the tab are hidden on this screen only (README of `hc-window`, "An artifact beside the coordinator").
- On a phone, on a narrow window and without `tenant.hc-window` there is no such button, and Shift and a click opens the
  page on its own. Without a coordinator the window does the same.
- The browser opens no window for this press. Every other press on a link stays as the browser has it.

`split-page.ts` is the contract of the component that the window draws. `tenant.hc-window` has a copy (`stored-page.ts`):
change both together.

## The count

**The number at the link is the badge of servr.** The rows of the pages that count show "New". The rule is servr's: a
page that is not archived, is newer than servr's file of marks, and was not opened yet. A small Python program
(`servr-marks.ts`) asks servr's own module `band_counts.py` on the computer that holds the store.

**The count needs the program `servr` in `PATH` or `~/.local/bin` on that computer**, or a link or a short start script
there that leads into servr's folder. The plugin looks nowhere else. A servr that is named only in `tenant.servr.json` (the
setting of the plugin `tenant.servr`) gives no count: the link then shows no number, no row shows "New", and opening a
page marks nothing.

- servr keeps the marks for each sign-in name, and Pi Roam does not know that name. servr has one owner, so a page counts
  as opened when any name in the file opened it.
- **A page that you open here counts as opened in servr too.** After its content came, the plugin marks it for each name
  in the file, with servr's `SeenMarks.mark`. This is the one write of the plugin besides Archive and Restore. Without a
  name in the file it writes nothing. When a mark fails, the page still shows and stays "New"; the log of the Pi says why.
- The count is read each 60 seconds while a page of an owner holds the link, with one read for all. After a failed read
  or without a connection, it shows `?` and no old number. A store folder that is not there counts as empty; one that
  cannot be read is a failed read. "Read again" on the list reads the count too.
- Without servr, or before servr made its file, there is no count and no error.
- Without `python3` on that computer, the count always fails, so the link shows `?`.
- When servr's server writes the file at the same moment, one of the two marks can get lost: its lock holds only inside
  that server. The file itself stays whole, as each write replaces it in one step. A page whose mark got lost shows as
  "New" until you open it again.

## Configuration

Nothing is necessary when `artifactr` works for the user that runs the Pi. The plugin looks for `artifactr` in `PATH`,
then in `~/.local/bin`. For another place, set the path in `tenant.artifacts.json` in the Pi's config folder
(`pi-roam paths` names it):

```json
{ "artifactr": "/path/to/artifactr" }
```

Which computer holds the store is the key `remote` in artifactr's own configuration. The plugin reads it anew for each
call and has no setting for it. With `remote`, the Pi's user needs an `ssh` that connects without a question.

## How it reads

| What | How |
| --- | --- |
| List | `artifactr --json list` |
| Archive, restore | `artifactr archive -- <slug>`, `artifactr restore -- <slug>`; the page changes only after artifactr printed its confirmation |
| Content of a page | the file `source` of the slug in artifactr's store, with a small Python program (`reader.ts`) |
| Count, mark as opened | servr's own `band_counts.py`, called by a small Python program (`servr-marks.ts`) |
| Walkr sessions | the start of each `session.json` below `~/.local/.walkr`, with the same program |

**No command of `artifactr` prints the content of a page, and none lists Walkr sessions.** So the plugin reads those
files itself, on the same computer and with the same `ssh` options as artifactr. The program (`reader.ts`) goes over
standard input, follows no link below a store's folder and writes nothing.

- No shell on this computer takes part. The only words of a request that reach a command are a slug, and only when it is
  in the list and has artifactr's form.
- Limits: 10 MiB for an HTML page (artifactr's own limit), 1 MiB for a Markdown page, 40 s for `artifactr`, 30 s for a
  read. At most 4 contents are read at a time, and all who open one page share its read. The newest page past the 4
  waits for a place; one that waited before it says that too many are being read.
- The list loads no page. Only the page that you open is read, and when you go on quickly, only the last one shows.
- A list is read when its page opens, then each 60 s while it shows, and never while no page shows it. When a read
  fails, the last rows stay with their time, the reason and "Try again". When there are no rows yet, the reason shows
  instead of an empty list.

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

**A script in a stored page can still send data away, so scripts run only after the button.** The policy stops loads and requests, not WebRTC, and Chrome 152
has no working rule for that. Such a script can send the page's own text and the network address of the reader, and the
reader sees nothing. It has nothing of Pi Roam or of another stored page to send.

The cost of the policy: a stored page that loads a script, a style or a font from the network shows without it, and
after "Run its scripts" a link to another site does nothing. A page that navigates itself loses its frame, and "Open
again" brings it back.

Markdown is drawn by the Pi's own renderer. HTML in it stays text, and a `javascript:` link is no link.

## Differences from artifactr and from Herdr

- A slug that starts with `-` (possible in a store with old uploads) shows in the list but does not open.
- The Walkr panel of Herdr checks the checksum and the file mode of a Feedback session. This plugin checks the schema, the version,
  the id and the status, and shows the row without them.
- The plugin reads the sessions of this computer and of artifactr's `remote`. When one of the two reads fails, the Walkr
  list says so and does not show the other half as the whole.
- No delete, no upload and no new title: use `artifactr`.

## The Walkr page itself

This plugin only lists the sessions that wait. The plugin `tenant.servr` shows a session in Pi Roam and takes your
answer: open its page "Walkr" from the title bar. The row here shows servr's own address of Walkr. It is a loopback
address (`127.0.0.1`) of the computer that holds the session, so it opens only in a browser there.

## Development

`package.json` names no local release, and there is no `biome.json`: the linter at the root of this repository refuses a
second root configuration. Copy the folder out of the repository, add
`{ "root": true, "extends": ["@earendil-works/pi-roam/biome.plugin.json"] }` as `biome.json`, install Pi Roam there, then
run `npm run check` and `npm test`. The tests use a stand-in store and never the real one.
