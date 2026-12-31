# Work on the plugin

This page is for a person who changes the plugin or links to it. It says why the plugin does not trust a folder, how it runs Git, and which parts are copies.

[Check, try, and install a plugin](../../../docs/check-a-plugin.md) has the commands. `npm run test:server` starts hostile programs, but only inside its own temporary folder.

## Link to the page

Another plugin links to the changes of a terminal with `homePath(address.split("/"), plugin("tenant.hc-files").app("files"))` and `useLinkHref()`. [The other addresses](reference.md#addresses) are in the reference.

## Why the folder is not trusted

A repository can name programs in its configuration, and Git starts them even for a plain `git diff`. So whoever can write into that folder could run a program as the user of the Pi. A `.git` folder can also point to the content of another repository. So `repository.ts` finds the repository itself, refuses [the ones that borrow content](reference.md#repositories-that-are-not-read), and does not look into submodules.

For each command, it turns off hooks, the pager, external diffs, text converters, filters, file system monitors, transports, and `diff.orderFile`. The pattern files `core.attributesFile` and `core.excludesFile` count as empty if they name something other than a regular file of at most 4 MB.

It does not find a link deeper in `objects`, to a single object or pack.

## No write and no lock

`git diff` writes the index again when a file has a new time, even with `--no-optional-locks`. An agent's `git add` could then fail. So each read works on a copy of the index, in a folder `hc-files-index-…` of the system's temporary folder. Only the user of the Pi can open it. The parts of a split index are joined in the copy.

The copy goes away after the read, after an error, and when the server ends. After a `SIGKILL` or a power loss it stays, and you can delete it.

## Memory

Each Git command can use at most 1 GiB of data (`ulimit -d` of `/bin/sh`). On a system without this limit, only the 15 seconds and the checks of the pattern files hold.

## How it calls hc

The program `hc` starts a core when none runs. `hc.ts` gives it a state folder that cannot be made, so here it does not. If `XDG_RUNTIME_DIR` is not set, the plugin also gives it the path of the socket, and `hc` then ignores a `socket` in its `config.toml`.

## Change these together

| Part here | Comes from |
| --- | --- |
| `patch.ts`, `word-diff.ts`, the way of `diff-view.tsx` | `apps/roam/plugins/vcs`. That review needs a Pi session and is not exported |
| The switches in `repository.ts`, the reading of Git's output in `changes.ts` | `apps/roam/plugins/git` |
| `wire.ts` | `plugins-local/hc-chat` |
| The timeline and the address of a chat in `hc-chat.ts` | `own.ts` of `plugins-local/hc-chat`. `scripts/plugin-contracts.test.mjs` compares the timeline |
| The address of a terminal, `useTerminalPath` in `route.ts` | `plugins-local/hc-terminal` |
