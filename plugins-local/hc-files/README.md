# Files of hc

This page shows the folder of a terminal of `hc` (herdr-core): its Git changes, its files, and the prompts of its session. It is **read only**. Only an owner of the Pi can read it, and only for terminals on the computer of the Pi.

| You want to | Read |
| --- | --- |
| Look up an address, a limit, the setting, or why a file or a repository does not show | [Reference](docs/reference.md) |
| Link to the page, change the plugin, or know why it does not trust a folder | [Work on the plugin](docs/develop.md) |

## Open it

1. Press **Files**, the folder icon in the title bar. With the plugin `tenant.bar`, it is behind **Pages**.
2. Choose a terminal.
3. Choose one of the three parts:

	- **Changes** compares the working files with the index, the head commit, or the commit where the branch left the integration branch. New files are in each comparison. Press a line number to open the file at that line.
	- **Files** shows one level of the folder at a time, and searches by name.
	- **Timeline** shows the last 30 turns of the session, the newest first. Press a prompt to open the chat.

A file whose name says that it holds secrets shows its name and no content. So does a file that Git ignores.

Warning: Only the name of a file is checked. A password in a file with a usual name shows.

## What it needs

- `hc` and `git` on the `PATH` of the server of the Pi. If the page does not find a running `hc`, set `HC_SOCKET` for that server, by the rule for [where to look for hc](../hc-window/docs/develop.md#where-it-looks-for-hc).
- For the timeline, the plugin `tenant.hc-chat` 0.6.0 or newer.
