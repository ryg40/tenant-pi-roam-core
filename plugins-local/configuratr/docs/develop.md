# Work on Configuratr

This page is for a person who changes the plugin. It says how you test it, how you build its page again after a change of servr, and which files must stay the same as in other plugins.

## Test it

`sh plugins-local/check.sh configuratr <release folder>` checks and tests a copy of the plugin. The tests use a stand-in for servr, and a new home folder with invented secrets, never yours. To use the real modules of servr in the same made-up home, set `CONFIGURATR_SERVR=<path to packages/servr>` for `npm test`.

## Build the page again

`servr-ui/configuratr-ui.js` is made from servr's own page. Build it again when that page changed.

1. Run `npm ci` in `<packages/servr>/app`, which brings Svelte, and `npm ci --ignore-scripts` in the root of this repository, which brings esbuild.
2. Build the file:

	```sh
	node plugins-local/configuratr/servr-ui/build.mjs <path to packages/servr>
	```

3. Check it. This command writes nothing, and ends with 1 when the file is not the one of this servr:

	```sh
	node plugins-local/configuratr/servr-ui/build.mjs <path to packages/servr> --check
	```

The build stops when servr has a file or a control that `build.mjs` does not know, when a text that it replaces changed, or when servr's code reaches for the window or the network. The message names the place. Read the change of servr before you adapt `build.mjs`. The build looks for patterns, and it does not check servr's Python modules. The tests with `CONFIGURATR_SERVR` do.

## How it works with servr

- `bridge.ts` holds a Python program that loads servr's modules. It runs with `python3 -I -B`, without a shell. One process stays ready for reads and saves.
- servr decides what can change and how a file is written (`configuratr_write.py`, `configuratr_skills.py`). `saves-bridge.ts` adds the check of the copy, and the way back.
- The plugin does not use `POST /api/configuratr/save`, because servr takes it only from a browser that signed in to servr.
- `harnesses.ts` names the agent programs that show. The plugin leaves out what servr says of another one.

## Keep these files the same

`pop-out.tsx`, `pop-out.module.css`, and `servr-address.ts` are the same files in `servr`, `artifacts`, `configuratr`, `memory`, and `hc-chat`. No test compares them.
