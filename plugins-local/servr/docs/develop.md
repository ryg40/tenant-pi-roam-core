# Work on Travelr and Walkr

This page is for a person who changes the plugin. It says how you test it, how you build the two pages again after a change of tenant-pi, and which rules the code must keep.

## Test it

`sh plugins-local/check.sh servr <release folder>` makes a copy of the plugin and runs all checks. Do not add a `biome.json` to this folder, because the linter refuses a second root configuration in the repository.

Warning: do not test an answer on a real session. The first one is final. Set `HOME` to a new folder, and make a session there with `walkr-compare --here create`.

## Build the page of Travelr

`travelr-ui/travelr-ui.js` is made from the Travelr pages of servr and the stand-ins in `travelr-ui/src/`. Build it again when they changed.

1. Run `npm ci` in `packages/servr/app` of tenant-pi, which brings Svelte, and `npm ci --ignore-scripts` in the root of this repository, which brings esbuild.
2. Build the file, and check it:

	```sh
	node plugins-local/servr/travelr-ui/build.mjs /path/to/tenant-pi/packages/servr
	node plugins-local/servr/travelr-ui/build.mjs /path/to/tenant-pi/packages/servr --check
	```

## Build the page of Walkr

`walkr-ui/walkr-ui.mjs` is made from `packages/walkr/src/`. It needs `npm ci --ignore-scripts` in the root of this repository.

```sh
node plugins-local/servr/walkr-ui/build.mjs /path/to/tenant-pi/packages/walkr
node plugins-local/servr/walkr-ui/build.mjs /path/to/tenant-pi/packages/walkr --check
```

Both builds replace exact texts, and stop when such a text is not there exactly one time. `--check` writes nothing, and fails when the file is old.

## How it reads

`bridge.ts` is a Python program that the plugin sends to `python3` on the computer with the data. It loads servr's own modules and writes nothing to disk.

- Travelr needs `travelr_page.py`.
- For Walkr, one process stays ready until 60 seconds without a call. It loads `walkr_front` again for each request, so a new list of allowed requests counts at once.

## What the bridge to Walkr must keep

- **Only owners.** The page of Walkr reaches the server only through `WalkrBridge.pass`. It passes `GET` and `POST` below `/_walkr/compare/api/` and `/_walkr/feedback/api/`, and only what `walkr_front.listed` allows.
- **One send.** A `POST` goes out one time, after a read proved the token. The plugin never sends it again by itself. A `GET` can go out a second time.
- **The same version.** The page has the `SERVER_PROTOCOL` of Walkr, and the bridge compares it before each request.
- **A public page without data.** `/x/tenant.servr/walkr/page/<digest>/` has only code. The document answers only as a frame. Its content policy (`frame-route.ts`) lets it connect to nothing.
- **Options cannot act.** `known-elements.ts` keeps known and custom elements, and takes the target from each link. The frame of an option has no `allow-scripts`. A page without `<!doctype html>` shows in standards mode.
- **Each person apart.** Each key in the storage of the browser has the ID of the person. A request without an answer is kept by session and `actionId`. A draft goes away only after Walkr confirmed it, or after its text is in **Not in Walkr**.

## The data of Travelr for other plugins

The local contract `work` (`work.ts`) has the initiatives, their workstreams, and the issues of each. `tenant.issues-to-jira` uses it. The contract asks nobody who they are, so a plugin that shows the data must admit only the right people. A plugin of another folder writes the contract down again in the same form.

## Keep these files the same

The rule for three files is in [Work on Configuratr](../../configuratr/docs/develop.md#keep-these-files-the-same).
