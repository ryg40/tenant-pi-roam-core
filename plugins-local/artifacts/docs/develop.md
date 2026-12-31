# Develop Artifactr

This page is for a person who changes the plugin `tenant.artifacts`: how it reads and writes, which files it shares with other plugins, and how to build and test it.

## How it reads and writes

| What | How |
| --- | --- |
| The list, the count, the pictures, and each change | `servr-store.ts`: a Python program that uses the module `servr_server` of servr, on the computer that holds the store |
| Filter, order, groups, and paging | `servr-page.ts`, on the server of the Pi. It gives the same result as `artifactr_page` in `servr_server.py` |
| The content of a page | `reader.ts`: a Python program that reads the file `source` of the page |
| The Walkr sessions | `reader.ts`: the start of each `session.json` below `~/.local/.walkr` |
| The page of the list | `servr-ui/artifactr-ui.js`: the page of servr in a shadow root |

These rules hold:

- **No text of a page reaches a shell.** The programs go over standard input. Their arguments are JSON in base64url. A slug must have the form of artifactr and be in the list.
- **A change names what the person saw.** It carries `version` and `moveId`. The store refuses it when the page is another one by now.
- **One thing after the other.** Lists, changes, and marks share one queue, so an old list never takes the place of a newer one. Contents and pictures do not wait in it.
- **Few calls.** One call takes up to 50 changes or 15 pictures, because over SSH each call costs about 0.6 seconds.
- **The browser gets what it shows.** It gets one page of the list, not the whole store. It gets the content only of a page that somebody opens or downloads.
- **A failed read is no answer.** The count then shows `?`, and the routes of the pictures answer 503.
- **The file of marks is never made here.** When it is not there or cannot be read, a mark is refused, and the log of the Pi says why.
- **A mark is checked.** The plugin reads the file again after 0.2 seconds, and marks again up to three times, because the lock of servr holds only inside servr. With several sign-in names, it writes each one in turn. When a later one fails, the first mark stays.

`result-state.ts` holds the rules of the messages about changes. `arrival-tracker.ts` holds those of the notices.

## Parts that other plugins have too

A plugin cannot import from another one, so some files are copies. Change all copies together.

| File | Also in | Compared by a test |
| --- | --- | --- |
| `page-links.ts` | `tenant.docsite` | Yes, `scripts/plugin-contracts.test.mjs` |
| `light-page.module.css` | Each plugin with a page of servr | Yes, the same |
| `pop-out.tsx`, `pop-out.module.css`, `servr-address.ts` | `servr`, `configuratr`, `memory`, `hc-chat` | No |
| `split-page.ts`, the contract of the page beside the coordinator | `tenant.hc-window`, as `stored-page.ts` | No |

The plugin also writes to two places of other plugins: `page-counts` of `tenant.hc-window` for the number in the right rail, and `items` of `tenant.toasts` for the notices.

## Build the page of servr again

`servr-ui/artifactr-ui.js` is a build of the Svelte page of servr, its styles, and the stand-ins in `servr-ui/src/`. Build it again after a change of that page in servr.

1. Run `npm ci` in `packages/servr/app` of your tenant-pi, and at the root of this repository.
2. In `plugins-local/artifacts/`, build the file:

	```sh
	node servr-ui/build.mjs /path/to/tenant-pi/packages/servr
	```

3. Check that the file fits that servr. This writes nothing:

	```sh
	node servr-ui/build.mjs /path/to/tenant-pi/packages/servr --check
	```

`build.mjs` changes exact pieces of the source of servr. When servr changed one of them, the build stops and says so.

## Test it

[Check, try, and install a plugin](../../../docs/check-a-plugin.md) says how to make a release folder and install the plugin. Then run this at the root of the repository, with your folder:

```sh
sh plugins-local/check.sh artifacts <release folder>
```

The tests use a stand-in for the store, never the real one. Do not add a `biome.json` to this folder: the linter refuses a second root configuration in the repository.
