# Travelr and Walkr

`tenant.servr` shows two pages of servr in Pi Roam, for the owners of the Pi only:

- **Travelr:** what the sessions did. The counts, the initiatives with their workstreams and issues, "Unsorted", the
  stale issues with the reason, the proposed tracker updates, a card for each repository and the recent sessions. The
  older sessions come on demand. A search covers all of it. Read only.
- **Walkr:** the sessions that wait for the owner first, then the others, and the archive. A Compare or a Feedback
  session opens in the page, and the owner answers it there.

Two links in the title bar open the pages: beside a coordinator in the window of `tenant.hc-window`, when that plugin is
there and the screen is wide, else on their own. The pages fit from a width of 320 px.

The link to Walkr shows how many sessions wait, or "?" when the last read of that number failed or the page has no
connection to Pi. It shows no number when none waits, and also when Walkr is not on the computer that holds the data. A
person who is not an owner gets no link and no data.

| Address | Shows |
| --- | --- |
| `/?app=tenant.servr.travelr` | Travelr |
| `/-/~repo/<name>?app=tenant.servr.travelr` | one repository |
| `/-/~initiative/<id>?app=tenant.servr.travelr` | one initiative with its tree |
| `/-/~stale?app=…`, `/-/~updates?app=…` | the stale issues, the proposed updates |
| `/?app=tenant.servr.walkr` | the sessions |
| `/-/~archive?app=tenant.servr.walkr` | the archive |
| `/-/~session/<id>?app=tenant.servr.walkr` | one session |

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

## How it reads

One Python program (`bridge.ts`) goes over standard input to `python3` on the computer that holds the data. It loads
servr's own modules there, so the counts, the trees, the stale issues and the rule for "waits for the owner" are servr's
and not a copy of them. It writes nothing to the disk.

| What | Read again while a page shows it |
| --- | --- |
| Travelr | each 60 s |
| The list or the archive of Walkr | each 15 s |
| One session | each 8 s |
| The count at the link | each 60 s |

- All pages of all owners share one read. When no page shows a thing, nothing reads it. The count is read while a page
  of an owner is open.
- A read names the revision that the Pi has. When nothing is new, only that comes back.
- The browser gets the part that it shows, and not the file: the first view of Travelr has the heads of the initiatives
  and repositories and the recent sessions. The list of Walkr comes with the first 25 sessions of each group and the
  counts, and 50 more at a press.
- A session that asked for a next round looks for it at each read, until the agent made it.
- When a read fails, the last data stays, with its time, the reason and "Try again". Travelr also says when servr wrote
  its data, and says that data is old by servr's own limit.
- The pause doubles with each failed read in a row, up to 2 minutes. "Try again" reads at once.
- The page names the cause: a servr of another version (a function, an argument or a field is not there), data that servr
  can not draw, or a time limit.
- A file of another `schemaVersion` does not show: the page names the version.
- Limits: 50 s for the program, 65 s for a call. A text longer than 200,000 characters is cut, and the page says so.

## How it answers

The plugin never writes a file of Walkr. It finds Walkr's server as servr's own server does, and sends the answer to the
same address as Walkr's own page, with the page token, so all checks of Walkr count. When no server runs, that starts
one, also when the list or a session only opens. The server ends by itself, but not while a page shows the list or a
session: each read keeps it awake.

With the data on the computer of the Pi, Walkr's server starts inside the service of the Pi, so a restart of that
service can end it; the next read starts it again. The program also looks in `~/.local/bin`, after `PATH`.

- The address and the tokens stay in the program and in the memory of the Pi's server. They are in no answer to the
  page, no log and no error text.
- **One press sends one time.** The first answer is final in Walkr. When the reply gets lost, the plugin reads the
  session and says what Walkr holds: your answer, another one, or none. It does not send again. When it cannot read the
  session, it says that the result is not known, until a later read is good.
- Opening a session marks it as seen, as Walkr's page does.
- After an answer the page says that the answer waits for the agent, then when the agent received it.
- What you typed goes away only when Walkr holds exactly that text: each comment, pick and note for itself. So a text
  that you type while an answer is on its way stays. When another answer was there first, your words show beside it with a
  warning, to copy or to delete. For an answer to several items the page says for each item what Walkr holds.
- These words are in the storage of the browser, also over a reload. Two tabs with one session have one place there: the
  last one that writes counts for a reload.

## The content is not trusted

An option can hold HTML of anyone. It shows in a frame with an empty `sandbox`, and its answer carries the policy
`default-src 'none'` with `sandbox`. No script runs, nothing loads from the network, and the page has an origin of its
own. Pictures work as `data:` only.

A policy does not stop a connection without a request, as `<link rel="preconnect">` makes one, also in a page inside of
the page (`<iframe srcdoc>`). So the plugin has a list of the elements that a page keeps (`frame-route.ts`): text, tables,
forms, pictures and drawings. Each other one becomes an element that does nothing, whatever its name. No page inside of
the page is on the list, so the list counts for all of it. Tried with Chrome, 106 ways to connect on two pages: no
connection and no lookup of a name, also with a press on each link and button.

The address of a frame is made for an owner only. It is good for one load and for 60 seconds, and only a frame gets an
answer. A link in such a page leads nowhere, also one to a place in the same page: Chrome connects at the press, before the
policy refuses the way. Elements with a name of their own (`<my-card>`) lose their tag and keep their content.

Text and Markdown show as plain text, as in Walkr.

## What is not here

- **Pickr:** marks on parts of an option.
- **The Renderer switch** of Walkr's page.
- **Delete for good.** Archive and Restore are here.
- The marks on the words that changed against the source text of a Compare session. The source shows above the options.
- A frame does not grow with its page. Drag its lower edge, or use the zoom.
- Travelr: no change to an issue or to a proposed update.

## Development

`package.json` names no local release, and there is no `biome.json`: the linter at the root of this repository refuses a
second root configuration. `sh plugins-local/check.sh servr <release folder>` makes a copy with both and runs all checks.
The tests of the server use a stand-in servr (`test/stand-in-servr.ts`) and never a real one. `test/words.test.tsx` tests
the page without a server.

To try the answers by hand, use a Walkr of your own: another `HOME` for the Pi and for `walkr-compare --here create`.
**Do not test an answer on a real session: the first one is final.**
