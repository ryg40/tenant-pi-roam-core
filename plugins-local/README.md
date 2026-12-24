# The plugins of this fork

Pages of Pi Roam, for the owners of the Pi only. Most of them take the place of the Herdr window and of servr. hc (herdr-core) stays the program that holds the terminals: Herdr and these pages show the same ones, and you can use both at one time. Each plugin has a README with its rules and limits.

## What you need

Most of these plugins show another program that runs on the computer of the Pi. **The release has none of these programs, and installs none:**

| Program | What it is |
| --- | --- |
| hc (herdr-core) | Holds terminals and the coding agents in them, and keeps them alive. A plugin that needs it opens its socket or runs `hc`. Source: [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core) |
| Herdr | The desktop window for hc. The plugins were made with [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), so a panel that they name can be missing in yours |
| tenant-pi | A kit for Pi: command rules, language rules, skills and helper programs. Source: [tenant-pi-core](https://github.com/ryg40/tenant-pi-core) |
| servr | The local web app of tenant-pi |
| artifactr | A program of tenant-pi that stores HTML and Markdown pages |
| OpenViking | A server that keeps the memories of agents |

`sh scripts/fork-doctor.sh` checks hc, tenant-pi and, for the plugins that are on, servr, artifactr and the connection to OpenViking. Each fault comes with its repair ([docs/branches.md](../docs/branches.md#check-a-computer)). It does not check Herdr, and not whether your Pi agents name their session to `hc-chat`.

**Without any of them you can use `todos`, `worktrees` (with Git), `bar` and `torch-light`.** `bar` only orders the entries of the other plugins, and `torch-light` only changes the light colours. `memory` needs only an OpenViking server, and `hc-agents`, `hc-terminal`, `hc-start`, `hc-machines` and `hc-window` only hc. The column "Needs" below names the programs of each plugin. The others start without their program too: their page then says what is missing, or shows nothing. The exception is `kit` ([Configuration files](#configuration-files)).

## What replaces what

A name in brackets is that of the page and its link.

| Plugin | Needs | In place of | What is different |
| --- | --- | --- | --- |
| `hc-window` | hc. Shows the pages of `hc-terminal`, `hc-chat` and `hc-start`. Its menus and buttons lead to `hc-files`, `todos` and `hc-roles` | the Herdr window: spaces, tabs, splits | Has a second page with all agents of a space by role. Starts, splits, names and closes through `hc-start`. A view cannot be dragged to another tab |
| `hc-terminal` | hc | a terminal pane | A terminal has the size of the page or the Herdr window that you used last. The other one draws it smaller |
| `hc-chat` | hc, `python3`. To write to a Pi agent: a start with `hc-start`, or the extension of Pi in that Herdr fork | the chat pane, and Chatr of servr | One picture for each message, and only to agents on this machine. A new Pi from `hc-start` takes its first message here, each other agent in its terminal |
| `hc-agents` | hc | the overview of agents | Marks an agent as seen when its terminal or chat is on the screen of an owner. Its sound and its notice wait 3 seconds, and need an open page |
| `hc-start` | hc | the menu for a new tab, and the actions of a terminal | A Herdr window gives a moved terminal its pane in the shared layout; without one `hc-window` does |
| `hc-roles` | hc, tenant-pi (`herdr-role-set`) | the role models of a space | Has its own sets and favorites. It cannot read those of Herdr |
| `hc-machines` | hc, `ssh` | connecting, renaming and forgetting a machine | No update of hc. A password or a host key needs a terminal |
| `hc-files` | hc, Git. The timeline: `hc-chat` | the panels for files, changes and the timeline | Read only, and only folders of this computer |
| `worktrees` | **Git only.** With hc it also knows who works in a worktree | the worktree dialogs | Never removes with force. Only this computer |
| `todos` | **Nothing**. To send a to-do to an agent: `hc-chat` | the to-do panel | Its own lists. "Import" takes the text of a Herdr list; there is no sync |
| `owner-tasks` | The tasks: the owner-task producer, which only the full edition of tenant-pi has. The notices about agents: hc | the owner rail | Both show the same tasks. Without a producer it has only the notices. Notices on a phone need https |
| `quota` | the readings that tenant-pi writes | the quota meters | Read only, from the same files |
| `artifacts` (Artifactr) | artifactr, `python3`. The count: servr | the artifacts and Walkr panels, and Artifactr of servr | The link counts the pages that you have not opened yet. Walkr sessions show as a list only; `servr` answers them |
| `configuratr` (Configuratr) | servr with tenant-pi, `python3` | Configuratr of servr | Takes a save back. Has no explanations, and doesn't upload servr's page as a snapshot |
| `servr` (Travelr, Walkr) | servr with tenant-pi, `python3`. Walkr: Node | Travelr and Walkr of servr | Travelr is read only. Walkr has no Pickr, no Renderer switch and no permanent delete |
| `memory` (Memory) | OpenViking | Memory of servr | Only OpenViking, read only |
| `kit` | tenant-pi. Its memory search: OpenViking | the rules, skills and memory search of tenant-pi, for sessions of Pi Roam | Gives these texts and the memory only to a session that only owners can reach |
| `bar` | **Nothing** | the header of servr | "Live" and "Preview" with the pages of servr, as its header has them. The other pages are behind the button "Pages", and in the window of `hc-window` in its right rail |
| `torch-light` | **Nothing** | the light colours of servr | Torch Light colours across Pi Roam in light mode, with a personal Light colours preference under Appearance; dark mode stays Pi's own |

## Try it

`try.sh` starts a test Pi of its own, apart from the Pi that you use. It was tried on Linux only: it needs the `realpath -m` of GNU.

1. Put Node 26.15.1 or newer, with its `npm`, into `PATH`. `TRY_NODE` can name the folder of another `node`.
2. Make a local release with the commands of [docs/branches.md, "Local plugins"](../docs/branches.md#local-plugins). They put it where `try.sh` looks. `TRY_RELEASE` can name another folder.
3. Start the test Pi with the plugins that need no other program. It prints a sign-in link: open it in a browser.

```sh
sh plugins-local/try.sh start todos worktrees bar
```

This example leaves out `kit` on purpose: without tenant-pi, `kit` refuses each command of each agent. Add the plugins whose programs you have, for example `hc-agents hc-terminal`. The other commands:

```sh
sh plugins-local/try.sh start               # all plugins of this folder, also kit: only with tenant-pi
sh plugins-local/try.sh link                # a new link, for one more browser
sh plugins-local/try.sh pi config check     # the configuration files and their mistakes
sh plugins-local/try.sh stop                # stops it and keeps its folder
```

**Warning: the test Pi shows your real terminals, tasks and files.** What you type, start, close or answer there is real. It also takes one of the four links for owner tasks: stop it when you are done.

Do not put its folder (`TRY_DIR`) below `/tmp`: Pi Roam watches the folder around it, and a full one costs a whole processor core. It listens on `127.0.0.1:8840`. From another computer, first run `ssh -L 8840:127.0.0.1:8840 <this computer>`.

## Configuration files

They go into the config folder of the Pi. `pi-roam paths` names it, and `try.sh pi paths` names the one of the test Pi. A change needs no restart of the Pi. All values here are invented.

| File | Needed | Example |
| --- | --- | --- |
| `tenant.kit.json` | **yes** | `{ "source": "/path/to/tenant-pi" }` |
| `tenant.hc-start.json` | no: the known agents that are installed | `{ "programs": [{ "id": "top", "name": "top", "run": ["top"] }] }` |
| `tenant.hc-files.json` | no | `{ "integrationBranches": ["develop"] }` |
| `tenant.worktrees.json` | no: `~/.herdr/worktrees` | `{ "directory": "~/worktrees" }` |
| `tenant.owner-tasks.json` | no: the producer on port 18766 | `{ "producers": [{ "url": "ws://127.0.0.1:18766/a2ui" }] }` |
| `tenant.artifacts.json` | no: `artifactr` in `PATH` | `{ "artifactr": "/path/to/artifactr" }` |
| `tenant.configuratr.json` | no: found from `servr` in `PATH` | `{ "servr": "/path/to/packages/servr" }` |
| `tenant.servr.json` | no: found from `servr` in `PATH` | `{ "servr": "/path/to/packages/servr" }` |
| `tenant.memory.json` | no: the connection of the agents | `{ "connection": "/path/to/ovcli.conf" }` |

**Warning: with `kit` and without a readable `source`, no agent of that Pi can run a command.** Write this file before you install `kit`, or leave `kit` out. `try.sh start` without names installs `kit` too. These have no file: `hc-window`, `hc-terminal`, `hc-chat`, `hc-agents`, `hc-roles`, `hc-machines`, `todos`, `quota`, `bar` and `torch-light`. When another plugin has no file, its row under [What replaces what](#what-replaces-what) says it.

On a Mac, the plugins that use hc look for its core in hc's state folder. They do not read a `socket` from hc's `config.toml`. None of this was tried on a Mac: when a page does not find hc there, set `HC_SOCKET` for the server of the Pi.

## Still only in Herdr

- The Neovim editor, and each other way to edit a file, and the commit of changes.
- More than one image in a message, images to an agent on another machine, and a new chat that starts its agent with the first message.
- Folders and changes of another machine, and its worktrees.
- Removing a worktree with force.
- A sound while no page of Pi Roam is open. `owner-tasks` then sends a notice, and the system decides about its sound.
- Themes, layouts and mods of the window.

Only in servr: Pickr, the Renderer switch and the permanent delete of Walkr, the page snapshot for another host and the explanations of Configuratr, and the memories of systems other than OpenViking.
