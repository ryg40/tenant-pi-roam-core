# Reference of Artifactr

This page lists the settings, the limits, and the addresses of Artifactr, when it reads the store, what counts as new, and why a page may not show.

## The program in another place

The plugin finds `servr` or `artifactr` in `PATH` or in `~/.local/bin`. A link or a short script that starts the program works too. Without such a program, it takes [the folder of tenant-pi](../../../docs/plugins.md#pages-that-wait-for-tenant-pi) that a profile names.

For a program in another place on the computer of the Pi, write its whole path into `tenant.artifacts.json` in the configuration folder of the Pi. The line `config` of `pi-roam paths` names the folder. If you start Pi Roam with `--pi` or `--dir`, add that option to the command.

```json
{ "artifactr": "/path/to/artifactr" }
```

## A store on another computer

The configuration of artifactr says which computer holds the store: the key `remote` in `~/.config/tenant-servr/config.json` on the computer of the Pi. The plugin has no setting of its own for it, and reads the file for each call.

- The user of the Pi needs an `ssh` that connects to that computer without a question.
- That computer needs `python3`, and `servr` or `artifactr` in `PATH` or `~/.local/bin`. The setting `artifactr` above does not count there.

## The address of servr

**Open in the browser** leads to `publicOrigin`, a key in the same `config.json` on the computer that holds the store. It must be an `https` address. Without one, there is no button.

| Here | On servr |
| --- | --- |
| The list | `/artifactr` |
| The archive | `/artifactr/archive` |
| One page | `/v/<slug>` |

The slug is the name of a page in the store. The link carries no sign-in of Pi Roam, and your filter does not go along.

## Addresses in Pi Roam

Each address ends with `?app=tenant.artifacts.stored-pages`.

| Shows | Address |
| --- | --- |
| The live pages | `/` |
| The archive | `/-/~archive` |
| One page | `/-/~page/<slug>` |
| The Walkr sessions | `/-/~walkr` |

## Limits

| What | Limit |
| --- | --- |
| An HTML page, and each download | 10 MiB |
| A Markdown page in the viewer | 1 MiB |
| The list with all its facts | 16 MiB |
| Pages that are read at a time | 4 |
| One call to the store | 30 seconds |
| The search field | 500 characters |

## What counts as new

The rule is that of servr. A page is new when it is live, is newer than the file in which servr keeps its marks, and was not opened yet.

- A page that you open here counts as opened in servr too, and the other way round.
- servr keeps the marks for each sign-in name, and Pi Roam does not know yours. So a page counts as opened when any name opened it.
- Without the file `artifactr-seen.json` of servr there is no number and no mark. This is no error.
- The number is `?` when the last read failed or the connection to Pi Roam is lost.
- When servr writes the file at the same moment, a mark can get lost. The page then shows **NEW** until you open it again.

With `tenant.hc-window`, the number also stands at **Artifactr** in the right rail.

## Notices about new pages

With the plugin `tenant.toasts`, a notice `ARTIFACTR · NEW` names each page that arrives. You see it on every page of Pi Roam. **Open** leads to it. One read of the store gives three notices at most, and each page gives one.

There is no notice for:

- a page that somebody restored from the archive
- a page that arrives while you see the list of live pages, or while the browser tab is hidden
- a page that the first read finds, after a start or after a failed read

## Messages about your changes

A message about a change that worked closes by itself: after 8 seconds with **Undo**, else after 6. It waits while the pointer or the keyboard is on it. **Undo** is there for **Archive** and **Restore**, not for **Delete** and **Mark as seen**. A message about a failure stays, also when you leave the list and come back.

## When the store is read

| When | What happens |
| --- | --- |
| A page of an owner is open | The store is read 60 seconds after the last read ended |
| You see the list | The store is read about every 15 to 20 seconds |
| You open the list | The last list shows at once. A read starts when the last one is 2 seconds old or older |
| The connection comes back, or you press **Try again** | A read starts at once |

A read waits for changes that are on their way. When a read fails, the last list stays with a warning and **Try again**.

## When a page does not show

| You see | Why | What to do |
| --- | --- | --- |
| "This page is too large to show here." | It is over the [limit](#limits) | Download a Markdown page of up to 10 MiB. For a larger one, use the store itself |
| "Too many pages are being read now." | Four pages are being read, and somebody asked for another one after you | Press **Try again** |
| "An earlier replacement did not end." | Somebody replaced the page and did not finish | Run the command that the message shows |
| "The page went away from its content" | Its script or a link led the page to another address | Press **Open again** |
| An HTML page stays empty | The browser does not say that it asks for a frame. This is so for Safari before 16.4, or a proxy that removes the header `Sec-Fetch-Dest` | Use a newer browser. Markdown pages show anyway |
| A page without its styles or pictures | It loads them from the network, which is [not allowed](protection.md#what-the-page-cannot-do) | Store the page with everything in one file |
| A page does not open, change, or show its picture | Its slug starts with `-`, as some old ones do | Use `artifactr` |

## Walkr sessions

The list has the sessions of the computer of the Pi and of the computer in `remote`. When one of the two cannot be read, the list says so and does not show the other half as if it were all.

Each row shows the address of Walkr. It begins with `127.0.0.1`, so it opens only in a browser on the computer that the row names.

The Walkr panel of Herdr checks the checksum and the file mode of a feedback session. This list does not. It checks the form, the version, the ID, and the status.

## Colors

The page is light on a dark device too. It is dark only when you choose the theme **Dark** in the preferences of Pi. With the plugin `tenant.torch-light` and its light colors **Torch**, the light parts have those colors. A stored HTML page keeps its own.
