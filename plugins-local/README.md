# The plugins of this fork

Pages of Pi Roam, for the owners of the Pi only. Most of them take the place of the Herdr window and of servr. hc (herdr-core) stays the program that holds the terminals: Herdr and these pages show the same ones, and you can use both at one time. Each plugin has a README with its rules and limits.

## What you need

Most of these plugins show another program that runs on the computer of the Pi. **The core edition brings hc for Linux x64 and for a Mac with Apple silicon, and its install puts it in place when you have none. The release has none of the other programs, and installs none:**

| Program | What it is |
| --- | --- |
| hc (herdr-core) | Holds terminals and the coding agents in them, and keeps them alive. A plugin that needs it opens its socket or runs `hc`. Source: [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core), and in this repository [programs/hc](../docs/branches.md#the-program-hc) |
| Herdr | The desktop window for hc. The plugins were made with [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), so a panel that they name can be missing in yours |
| tenant-pi | A kit for Pi: command rules, language rules, skills and helper programs. Source: [tenant-pi-core](https://github.com/ryg40/tenant-pi-core) |
| servr | The local web app of tenant-pi |
| artifactr | A program of tenant-pi that stores HTML and Markdown pages |
| OpenViking | A server that keeps the memories of agents |

`sh scripts/fork-doctor.sh` checks hc, tenant-pi and, for the plugins that are on, servr, artifactr and the connection to OpenViking. Each fault comes with its repair ([docs/branches.md](../docs/branches.md#check-a-computer)). It does not check Herdr, and not whether your Pi agents name their session to `hc-chat`.

**In the core edition, 18 of these plugins are part of Pi Roam and need no install:** `hc-window`, `hc-terminal`, `hc-start`, `hc-chat`, `hc-agents`, `hc-machines`, `hc-files`, `bar`, `torch-light`, `toasts`, `notes`, `todos`, `worktrees`, `mark-up`, `useful-prompts`, `tutorial-maker`, `jira-board` and `issues-to-jira` ([docs/branches.md](../docs/branches.md#plugins-that-the-core-has-built-in)). The last two are off until you switch them on.

**Without any of the programs above you can use `notes`, `todos`, `tutorial-maker`, `useful-prompts`, `worktrees` and `docsite` (with Git), `jira-board` (with Jira or its demo), `issues-to-jira` (with `jira-board`), `bar`, `torch-light` and `toasts`.** `bar` only orders the entries of the other plugins, `torch-light` only changes the look of the page (colours, typeface, corners, size of buttons), and `toasts` only shows notifications from other plugins. `memory` needs only an OpenViking server, and `hc-agents`, `hc-terminal`, `hc-start`, `hc-machines` and `hc-window` only hc. The column "Needs" below names the programs of each plugin. The others start without their program too: their page then says what is missing, or shows nothing. The exception is `kit` ([Configuration files](#configuration-files)).

## What replaces what

A name in brackets is that of the page and its link.

| Plugin | Needs | In place of | What is different |
| --- | --- | --- | --- |
| `hc-window` | hc. Shows the pages of `hc-terminal`, `hc-chat` and `hc-start`. Its menus and buttons lead to `hc-files`, `todos` and `hc-roles` | the Herdr window: spaces, tabs, splits | Has a second page with all agents of a space by role. Starts, splits, names and closes through `hc-start`. A view cannot be dragged to another tab |
| `hc-terminal` | hc | a terminal pane | A terminal has the size of the page or the Herdr window that you used last. The other one draws it smaller |
| `hc-chat` | hc, `python3`. To write to a Pi agent: a start with `hc-start`, or the extension of Pi in that Herdr fork | the chat pane, and the chat page (`/chat`) of servr | Matched to servr's `/chat` layout and Torch Light / Statue Dark palettes in React + CSS modules. One picture for each message, and only to agents on this machine. A new Pi from `hc-start` takes its first message here, each other agent in its terminal |
| `hc-agents` | hc | the overview of agents | Marks an agent as seen when its terminal or chat is on the screen of an owner. Its sound and its notice wait 3 seconds, and need an open page |
| `hc-start` | hc | the menu for a new tab, and the actions of a terminal | A Herdr window gives a moved terminal its pane in the shared layout; without one `hc-window` does |
| `hc-roles` | hc, tenant-pi (`herdr-role-set`) | the role models of a space | Has its own sets and favorites. It cannot read those of Herdr |
| `hc-machines` | hc, `ssh` | connecting, renaming and forgetting a machine | No update of hc. A password or a host key needs a terminal |
| `hc-files` | hc, Git. The timeline: `hc-chat` | the panels for files, changes and the timeline | Read only, and only folders of this computer |
| `worktrees` | **Git only.** With hc it also knows who works in a worktree | the worktree dialogs | Never removes with force. Only this computer |
| `todos` | **Nothing**. To send a to-do to an agent: `hc-chat` | the to-do panel | Its own lists. "Import" takes the text of a Herdr list; there is no sync |
| `notes` | **Nothing**. With hc it also lists the projects of open spaces | the scratch page of the editor | One plain Markdown file `.local/NOTES.md` per project, shared across worktrees, with autosave |
| `owner-tasks` | The tasks: the owner-task producer, which only the full edition of tenant-pi has. The notices about agents: hc | the owner rail | Both show the same tasks. Without a producer it has only the notices. Notices on a phone need https |
| `phone-desk` | hc, `python3`, `hc-agents`, `hc-chat` | nothing in Herdr | The web addresses for a phone app: the open questions, the agents and the answers from the phone, for owners only. No release of this repository has the app |
| `quota` | the readings that tenant-pi writes | the quota meters | Read only, from the same files |
| `artifacts` (Artifactr) | `servr` or `artifactr` (tenant-pi), `python3` | the artifacts and Walkr panels, and Artifactr of servr | Uses servr's own Artifactr UI (list, gallery, thumbnails, bulk archive, restore, delete and download) with Pi's isolated page viewer. The link counts the pages that you have not opened yet. Walkr sessions show as a list only; `servr` answers them |
| `configuratr` (Configuratr) | servr with tenant-pi, `python3` | Configuratr of servr | Compiled from servr's Svelte matrix page with on-demand explanations; also shows hooks, accounts and `Last saves` restore after `Modules`. Omits snapshot uploads and external host links |
| `servr` (Travelr, Walkr) | servr with tenant-pi, `python3`. Walkr: Node | Travelr and Walkr of servr | Travelr compiles servr's own pages and is read only (no search bar). Walkr runs servr's own bundled page (including Pickr, Renderer switch, Splice, and permanent delete) |
| `memory` (Memory) | OpenViking | Memory of servr | Only OpenViking, read only |
| `docsite` (Docsite-Internal) | Git | nothing | The documents of each repository in `~/git` of this computer: Markdown and HTML, read only. One repository can hold the documents of operations for the others. It needs no servr; it is only in the same part of the right rail |
| `kit` | tenant-pi. Its memory search: OpenViking | the rules, skills and memory search of tenant-pi, for sessions of Pi Roam | Gives these texts and the memory only to a session that only owners can reach |
| `issues-to-jira` | `jira-board`, and a repository at GitHub, Forgejo or Gitea. To link and submit: Jira set up in `tenant.jira-board.json`, and a tick at the project | nothing | Links issues to Jira tickets, makes tickets from issues, and an issue or a document from an open ticket. A document needs `docsite`. Writes to Jira or a repository only by your press. Without Jira it stops at the draft |
| `jira-board` | **Nothing** for its demo, else Jira. Its chat and its prompts: a model | nothing | The columns and cards of a Jira project, as Jira has them, with a chat and prompts for a ticket. Shows only the projects that you tick in its settings. Writes to Jira only by your press |
| `useful-prompts` | **Nothing**. For "Find prompts": a model that is signed in to Pi. To put a text into the box of a chat or to send it to a coordinator: `hc-chat` | nothing | Prompts to find by what you want to happen, to rate with your own stars, and to copy into a message, one or several together. The Prompt Builder makes one text of your request and the prompts that fit. A page, and a block in the left rail of `hc-window`. It keeps your stars and the model that you chose in the database of the Pi, and has no configuration file |
| `mark-up` | `hc-chat` | nothing | Marks up a picture before it goes to an agent: cut, move, turn, box, arrow, words and crop. It has no configuration file |
| `tutorial-maker` | **Nothing** | nothing | A storyboard and a timeline for how-to videos. Each video is a folder that an agent can write takes into. It starts no agent, and makes no finished video file yet |
| `bar` | **Nothing** | the header of servr | "Live" and "Preview" with the pages of servr, as its header has them. The other pages are behind the button "Pages", and in the window of `hc-window` in its right rail |
| `torch-light` | **Nothing** | the light and dark colours and the typeface of servr | Torch colours and servr's typeface across Pi Roam in light and dark mode. Under Appearance each person chooses Torch or Pi's own, for each mode |
| `toasts` | **Nothing** | the signal toasts of the window | Shows notifications from other plugins at the top right of every page, with auto-dismiss, swipe to close and reduced motion |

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

They go into the config folder of the Pi. `pi-roam paths` names it, with `--pi` or `--dir` if you start Pi Roam with that option, and `try.sh pi paths` names the one of the test Pi. A change needs no restart of the Pi. All values here are invented.

| File | Needed | Example |
| --- | --- | --- |
| `tenant.kit.json` | **yes** | `{ "source": "/path/to/tenant-pi" }` |
| `tenant.hc-start.json` | no: the known agents that are installed | `{ "programs": [{ "id": "top", "name": "top", "run": ["top"] }] }` |
| `tenant.hc-window.json` | no: all pages. "Edit Pages" in the window writes it | `{ "pages": { "roam": ["tenant.todos.todos"], "servr": ["tenant.memory.memory"], "other": [], "inactive": ["tenant.quota.quota"] } }` |
| `tenant.hc-files.json` | no | `{ "integrationBranches": ["develop"] }` |
| `tenant.worktrees.json` | no: `~/.herdr/worktrees` | `{ "directory": "~/worktrees" }` |
| `tenant.owner-tasks.json` | no: the producer on port 18766 | `{ "producers": [{ "url": "ws://127.0.0.1:18766/a2ui" }] }` |
| `tenant.artifacts.json` | no: `artifactr` in `PATH` | `{ "artifactr": "/path/to/artifactr" }` |
| `tenant.configuratr.json` | no: found from `servr` in `PATH` | `{ "servr": "/path/to/packages/servr" }` |
| `tenant.servr.json` | no: found from `servr` in `PATH` | `{ "servr": "/path/to/packages/servr" }` |
| `tenant.docsite.json` | no: `~/git` | `{ "operations": "ops-docs" }`, which `issues-to-jira` needs for a document from a ticket, or `{ "folders": ["~/work"] }` for another folder |
| `tenant.tutorial-maker.json` | no: `~/tutorials/videos` | `{ "folder": "~/videos" }` |
| `tenant.issues-to-jira.json` | for each tracker but public `github.com`. Jira is not set up here, but in `tenant.jira-board.json` | `{ "trackers": { "git.example.com": { "kind": "forgejo", "api": "https://git.example.com/api/v1", "key": "$GIT_TOKEN" } } }`. `key` is the name of a variable of the server, never the key |
| `tenant.jira-board.json` | yes, else its page shows only how to write it | `{ "jira": { "way": "demo" } }` for made-up tickets, or `{ "jira": { "way": "cloud", "address": "https://jira.example.com", "email": "ada@example.com", "key": "$JIRA_TOKEN" } }`. `key` is the name of a variable of the server, never the key |
| `tenant.memory.json` | no: the connection of the agents | `{ "connection": "/path/to/ovcli.conf" }` |

**Warning: with `kit` and without a readable `source`, no agent of that Pi can run a command.** Write this file before you install `kit`, or leave `kit` out. `try.sh start` without names installs `kit` too. These have no file: `hc-terminal`, `hc-chat`, `hc-agents`, `hc-roles`, `hc-machines`, `todos`, `notes`, `quota`, `bar`, `torch-light`, `toasts` and `phone-desk`. When another plugin has no file, its row under [What replaces what](#what-replaces-what) says it.

Without a runtime folder, as on a Mac, the plugins that use hc look for its core in hc's state folder. An hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that folder, when the variable `XDG_RUNTIME_DIR` is not set. They do not read a `socket` from hc's `config.toml`: when a page does not find hc, set `HC_SOCKET` for the server of the Pi.

## Still only in Herdr

- The Neovim editor, and each other way to edit a file, and the commit of changes.
- More than one image in a message, and images to an agent on another machine.
- Folders and changes of another machine, and its worktrees.
- Removing a worktree with force.
- A sound while no page of Pi Roam is open. `owner-tasks` then sends a notice, and the system decides about its sound.
- Themes, layouts and mods of the window.

Only in servr: the page snapshot upload and external host links of Configuratr, and the memories of systems other than OpenViking.
