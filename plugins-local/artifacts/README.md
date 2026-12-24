# Stored pages

`tenant.artifacts` shows two things of servr in Pi Roam, for the owners of the Pi only:

- **Pages:** the pages stored with `artifactr`, newest first, with title, repo, date and expiry. A search over title and
  repo, and a switch for the archived pages. Each page has its own address (`~page/<slug>`), its content, and Archive or
  Restore.
- **Walkr:** the Walkr sessions that wait for the owner, with title, repo, kind and age. Read only: `tenant.servr`
  shows and answers them.

servr does not have to run. The page opens from the icon in the title bar; a person who is not an owner gets no icon,
no list and no content.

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
| Walkr sessions | the start of each `session.json` below `~/.local/.walkr`, with the same program |

**No command of `artifactr` prints the content of a page, and none lists Walkr sessions.** So the plugin reads those
files itself, on the same computer and with the same `ssh` options as artifactr. The program goes over standard input,
follows no link below a store's folder and writes nothing.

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
