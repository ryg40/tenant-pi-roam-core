# Choose the edition of a plugin

A new folder in `plugins-local/` goes into both editions. This page shows how you build a plugin into the core edition, or keep it, or a part of it, out.

Work in [the worktree of your change](change-the-fork.md#make-the-change). After the steps of a section, go on with [Check the change](change-the-fork.md#check-the-change) and [Merge the change](change-the-fork.md#merge-the-change).

## Put a plugin into both editions

1. Add its row to the table [Local plugins](branches.md#local-plugins), with `core` as the edition.
2. Add its row to [the plugins of this fork](../plugins-local/README.md#what-replaces-what).

## Build a plugin into the core

Do this for a plugin that each Pi of the core shall have from its first start. It must work without a configuration file, and it must import no package except those of Pi Roam.

1. Put the plugin into both editions.
2. Add the line `plugins-local/<name>/` to `scripts/editions/core-in.txt`.
3. If the plugin needs a set-up before it is of use, choose one of these:

	- Add the same line to `scripts/editions/core-off.txt`. The plugin is then [off in the core](core-edition.md#parts-that-are-off).
	- Leave the plugin on, and let its page have an entry only when the plugin finds what it needs. Copy `page-entry.ts` and `use-page-entry.ts` of `plugins-local/docsite/`, and declare `PageEntry` in `own.ts` as there.

## Keep a plugin in the full edition only

The core does not name such a plugin.

1. Put the whole plugin into its own folder. No other plugin may import from it or name it in `requires`.
2. Add the line `plugins-local/<name>/` to `scripts/editions/core.txt`, below the line `# Only in the list of the full edition.` The core loses that line and all lines below it. A document about the full edition belongs there too.
3. Add its row to the table [Local plugins](branches.md#local-plugins), with `full` as the edition.
4. In `plugins-local/README.md`, write `†` after its name in each row about it. Name the plugin nowhere else on that page.
5. Add other names that would show it, such as the name of the program behind it, to `scripts/editions/core-names.txt`. Leave out a common word, because it gives false alarms. Look for that word in the texts yourself.

## Keep a plugin out of each release

Such a plugin stays on `local-dev` and in the builds from it.

1. Put the whole plugin into its own folder, as for the full edition.
2. Add the line `plugins-local/<name>/` to `scripts/editions/local-only.txt`, and none to `core.txt`.
3. Describe it only in the README in its folder. A row in the table "Local plugins" or in `plugins-local/README.md` would go into each release.

## Keep a part of a plugin out of the core

A whole file that the server reads only when it is there (`pluginFile`, in [the guide for plugins](../apps/roam/docs/plugins.md)) needs only its line in `core.txt`. For code that other files import, use a swap. In the core, one file then has the content of another one. A conditional import is not possible, because the build refuses `import()`.

1. Move the code into one file, for example `plugins-local/quota/harnesses.ts`. The other files import only this file.
2. Write `harnesses.core.ts` beside it, with the same exports and without the code, for example with an empty list. It must not import `harnesses.ts`, and no file may import it. Put types that both need into a third file.
3. Add the swap to `core.txt`:

	```text
	plugins-local/quota/harnesses.ts <- plugins-local/quota/harnesses.core.ts
	```

4. Add a line for each file that only this code needs, such as its tests and its document `HARNESSES.md`. Leave at least one test for the core.
