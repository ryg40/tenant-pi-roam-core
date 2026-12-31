# Reference

Look up the configuration of the programs, the labels of a new terminal, and the files that the plugin and its extension write.

## The programs

The form offers a shell, and each program of the list that the machine has. Without a configuration, the list has `pi`.

To change the list, write `tenant.hc-start.json` into the configuration folder. If you start Pi Roam with `--pi` or `--dir`, add the same option to the command `pi-roam paths`. Its line `config` names that folder. The file replaces the whole list:

```jsonc
{
	"programs": [
		{ "id": "pi", "name": "Pi", "run": ["pi"], "options": "pi", "models": ["provider/model"] },
		{ "id": "top", "name": "top", "run": ["top"] }
	]
}
```

| Key | Holds |
| --- | --- |
| `id` | A name of your choice, different for each program, but not `shell`. At most 64 lower-case letters, digits, `.`, `_`, and `-`, with a letter or a digit first |
| `name` | The name in the form |
| `run` | The program and its first arguments, each as one element |
| `options` | `pi` offers a model (`--model`) and a thinking level (`--thinking`), and lets the program take a first message. The core edition leaves out a program with another value, and the form names it. Without `options`, the program is your own command, and the form offers no choices for it |
| `models` | The models to offer. Without it, Pi has the `enabledModels` of its profile on this machine. For a Pi on another machine, write them here |

A program with `--` in `run` takes no first message.

The plugin looks for the programs with your interactive shell. The result counts for one minute. If this shell finds no `pi`, an install of the core edition starts [the Pi that it brings](../../../docs/hc-and-pi.md#pi-for-the-terminal).

## The labels of a new terminal

The labels are those of the Herdr app, so it shows the terminal at the same place.

| Label | Value |
| --- | --- |
| `herdr.space`, `herdr.tab` | The place, with a new ID for a new one |
| `herdr.seen` | `0` |
| `herdr.launch` | `p` and the ID of the start |
| `herdr.tab.name` | The name of a new tab, if you gave one |
| `herdr.split` | In a tab that exists: `auto`, `right`, or `down` |
| `where` | For the first terminal of a new space, `<folder> / <name of the tab>`, or `<folder> / 1` without a name. `<folder>` is only the last part of the path. For a new coordinator in Coding, `<project> / coordinator` |

Later, **Pin** sets `herdr.pinned` to `1`, and **Mark as seen** sets `herdr.seen` to the number of turns that ended.

### The label where

When an agent starts, the kit tenant-pi reads `where`. If the text after the last ` / ` is exactly `1` or `coordinator`, the agent becomes the coordinator of its space. A coordinator that is there already keeps the role.

- A new name of the tab or the space does not change the label. A move takes it off, also when the move is refused after that.
- The Herdr app writes its own text over the label. After a move, it can leave a terminal without one.

To give the role by hand, set the label before you start the agent in that terminal:

```bash
hc label <terminal> where="<space> / coordinator"
```

## What the extension writes

| What | Where | When |
| --- | --- | --- |
| The ID of the session and the path of its file | The record `desktop-chat` of the terminal | When a session starts or opens, and when Pi starts to work on a prompt. The record goes at the end |
| The ID of the session and the process number of Pi. With it, the chat can send a first message to this Pi | The record `pi-process` of the terminal | At the same moments |
| A question of `ask_user_question` | `~/.local/state/herdr-app/chat-requests/`, or the folder whose absolute path is in `HERDR_CHAT_REQUESTS_DIR` | While the question waits. The first answer file there goes to the tool |

A Pi without a screen, such as `pi -p`, and a Pi with an in-memory session write none of these.

The extension checks the folder of the questions each time. Only you may be able to read it, and no part of its path may be a link. The check begins below your home folder, or at `/` for `HERDR_CHAT_REQUESTS_DIR`.

## The copies of the extension

`tenant.hc-start/pi-chat.ts` names a copy in the folder `extension-<hash>` beside it. This is the copy of the default Pi Roam that started last, also when its version is older. If that file is missing or is not from Pi Roam, a Pi that you start here loads `<data folder of its Pi Roam>/tenant.hc-start/extension-<hash>/pi-chat.ts`.

A Pi that runs keeps its version until `/reload`. If it loaded the shared file, it then reads the copy that this file names now. Old copies stay, with a few KB each.

## License of the extension

`extension/` comes from the chat pane (`mods-local/chat-pane/`) of [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), and is changed. Its license is Apache-2.0, not that of this repository: [extension/LICENSE](../extension/LICENSE).
