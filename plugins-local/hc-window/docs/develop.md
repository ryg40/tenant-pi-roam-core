# Work on the window

This page says how you check the plugin, how the window finds and starts `hc`, and what you must change together. The rules for [the keyboard](keyboard.md) and [the layout](shared-layout.md) have their own pages.

## Check and install it

[Check, try, and install a plugin](../../../docs/check-a-plugin.md) has the commands. `npm test` runs these tests:

- The server, against a core in memory (`test/stand-in-core.ts`): who may read, what a write keeps, and two writers at the same time.
- The file of the pages, with real files.
- The page, with a stand-in for the terminal (`test/stand-in-terminal.tsx`): above all, that no key goes to a terminal that the person did not choose.

## The two editions

In the core edition, `first-look.core.ts` takes the place of `first-look.ts`. It decides:

- whether the window is the first page of an owner, and starts `hc` and a first shell by itself
- which programs have a chat
- which blocks of the left rail are on at first
- in which section of the right rail Commandr stands

## Where it looks for hc

The variable `HC_SOCKET` names the socket. Without it, the window follows the rule of `hc`:

1. The socket is `$XDG_RUNTIME_DIR/herdr-core/<session>.sock`. When the variable is not set, `/run/user/<uid>` takes its place.
2. Without the variable and without that folder, as on macOS, it is `<state>/herdr-core/<session>/<session>.sock`. `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`.
3. If `hc` started before the folder was there, the file `core.lock` in the state folder still leads to the socket of case 2.

`<session>` is `$HC_SESSION`, else `default`.

## How it starts hc

Only `core-start.ts` starts `hc`, with `hc server start`. All pages show the same start.

- **It outlives Pi Roam.** `hc` puts its core and its terminals into systemd units, on macOS into a job of `launchd`. So an update or a restart of Pi Roam ends no terminal. On a Linux without a systemd user manager, `hc` has only a session of its own. There, a service manager that ends all processes of Pi Roam ends `hc` too.
- **It gets few variables.** `PASSED` lists those of a login and of `hc`. No key and nothing of Pi Roam goes to `hc`, because each terminal would get it.
- **It must be on the `PATH` of the server,** which has `~/.local/bin` at its end. Without `hc`, the page shows the command of a build of Pi Roam Core on this computer, else the address with the instructions. It looks again at least every 10 seconds.

In the core edition, an open window starts `hc` once in a run of the server, but not when the server saw `hc` run before: then somebody stopped it. A reload of the plugin counts as a new run. A first shell opens only when `hc` lists no terminal, not even an ended one, and its layout was never written. Two Pis that open for the first time at the same moment can give one shell more.

## How it reads Git

`hc` does not know the branch. While a page shows the left rail, the server runs one short program on each machine every 30 seconds (`space-git.ts`). It reads the folder where the first terminal of each space is. It takes no lock, and fetches and changes nothing. It needs Git 2.31 or newer.

Each folder has 8 seconds. A machine that ran out of time rests for 5 minutes, because Git programs on a dead mount can stay there. A machine that gives no answer rests after the second time.

## Change these together

- The values in `panel-width.ts` are also in `desk.module.css`, `right-rail.module.css`, and `beside-panel.module.css`.
- The colors of the right rail are those of `plugins-local/bar/web.module.css`. It is dark blue in each theme. If a part of the rail reads another color token, add the token in `right-rail.module.css`.
- `data-tenant-pi-dark` keeps the left rail, the tabs, and the terminals in the grey of Pi in dark mode. The README of `tenant.torch-light` has [the rule](../../torch-light/README.md#parts-that-stay-grey).
- The first sections of the pages are in `page-lists.ts`.
- `hotkeys.tsx` and the editor in Preferences read a key with the same code, `recordPress` of `/v1/web/commands`.
- [The marks and contracts](for-plugins.md#marks-that-the-window-reads) are shared with other plugins.
