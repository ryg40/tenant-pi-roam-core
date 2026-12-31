# The plugins of this fork

This page lists the plugins that this fork adds to Pi Roam, with what each one does and needs. Most of them are pages that only the owners of the Pi can open. You can go on with the Herdr window and with servr: they show the same terminals and data.

| You want to | Read |
| --- | --- |
| Find a plugin | [The plugins](#the-plugins) |
| Switch a plugin on or off, or install one | [The plugins of the core](../docs/plugins.md#switch-a-plugin-on-or-off) |
| Write the configuration file of a plugin | [Configuration files](#configuration-files) |
| Try plugins apart from the Pi that you use | [Try the plugins in a test Pi](docs/try.md) |
| Change a plugin and check it | [Check, try, and install a plugin](../docs/check-a-plugin.md) |

## What you need

Most plugins show another program that runs on the computer of the Pi. The core edition installs `hc` on Linux x64 and on a Mac with Apple silicon, if you have none. You install each other program yourself.

| Program | What it is |
| --- | --- |
| hc (herdr-core) | Holds the terminals and the agents in them, and keeps them alive. [The program hc](../docs/hc-and-pi.md#the-program-hc) says how you get it |
| tenant-pi | A kit for Pi with rules, skills, and helper programs: [tenant-pi-core](https://github.com/ryg40/tenant-pi-core) |
| servr | The local web app of tenant-pi |
| artifactr | A program of tenant-pi that stores HTML and Markdown pages |
| OpenViking | A server that keeps the memories of agents |

`sh scripts/fork-doctor.sh` checks these programs and names the repair for each fault. It checks servr, artifactr, and the connection to OpenViking only for plugins that are on. [Check a computer](../docs/check-a-computer.md) explains the results.

Without its program, a plugin still starts. Its page says what is missing, or shows nothing. The pages of `artifacts`, `configuratr`, `docsite`, `quota`, and `servr` [have no entry until then](../docs/plugins.md#pages-that-wait-for-tenant-pi).

Warning: `kit` is the exception. Without tenant-pi and [its configuration file](kit/docs/set-up.md), no agent of the Pi can run a shell command.

## The plugins

| Plugin | What it does | Needs |
| --- | --- | --- |
| `hc-window` | [The window of hc](hc-window/README.md): spaces, tabs, and splits, the team of a space, and the projects in Coding | hc, `hc-terminal`, `hc-chat`, `hc-start` |
| `hc-terminal` | [A live terminal of hc](hc-terminal/README.md) in a page | hc |
| `hc-chat` | [The chat of each agent of hc](hc-chat/README.md) | hc, `python3`. To write to a Pi: [the chat extension](hc-start/README.md#the-chat-of-an-agent) |
| `hc-agents` | [All agents of hc by status](hc-agents/README.md), with a sound and a notice | hc |
| `hc-start` | [Starts, moves, renames, and closes terminals](hc-start/README.md) | hc |
| `hc-roles` | [The role models of a space](hc-roles/README.md) | hc, tenant-pi |
| `hc-machines` | [The computers that hc reaches](hc-machines/README.md) | hc, `ssh` |
| `hc-files` | [The files, Git changes, and prompts of a terminal](hc-files/README.md), read only | hc, Git. For the prompts: `hc-chat` |
| `architecture` | [An inventory in tables](architecture/README.md), such as hardware, apps, and accounts, with saved views and links | Nothing |
| `worktrees` | [The Git worktrees of a project](worktrees/README.md) | Git |
| `todos` | [The to-do list of each project](todos/README.md) | Nothing. To send a to-do to an agent: `hc-chat` |
| `notes` | [One Markdown note for each project](notes/README.md) | Nothing |
| `owner-tasks` | [The tasks that wait for you](owner-tasks/README.md), and notices about agents | For the tasks: the full edition of tenant-pi. For the notices: hc |
| `phone-desk` | [The web addresses for a phone app](phone-desk/README.md). No release of this repository has the app | hc, `python3`, `hc-agents`, `hc-chat` |
| `quota` | [What is left of each AI subscription](quota/README.md), read only | tenant-pi |
| `artifacts` | [Artifactr](artifacts/README.md), the stored HTML and Markdown pages | servr or artifactr, `python3` |
| `configuratr` | [Configuratr](configuratr/README.md), the set-up of the agents of this computer | servr, `python3` |
| `servr` | [Travelr and Walkr](servr/README.md) of servr | servr, `python3`. For Walkr: Node |
| `memory` | [The memories in OpenViking](memory/README.md), read only | OpenViking |
| `docsite` | [The documents of your repositories](docsite/README.md), read only | Git |
| `kit` | [The rules, skills, and memory of tenant-pi](kit/README.md) for the sessions of Pi Roam | tenant-pi. For the memory: OpenViking |
| `jira-board` | [The columns and tickets of a Jira project](jira-board/README.md), with a chat and prompts | Jira, or nothing for the demo. For the chat and the prompts: a model |
| `issues-to-jira` | [Links issues to Jira tickets](issues-to-jira/README.md), and makes one from the other | `jira-board`, and a repository at GitHub, Forgejo, or Gitea. For a document: `docsite` |
| `useful-prompts` | [Prompts for an agent](useful-prompts/README.md), and a Prompt Builder | Nothing. To find prompts for a request: a model |
| `mark-up` | [Draws on a picture](mark-up/README.md) before it goes to an agent | `hc-chat` |
| `tutorial-maker` | [Video Creator](tutorial-maker/README.md), a storyboard and a timeline for how-to videos. It makes no finished video file yet | Nothing |
| `diagram-creator` | [Diagram Creator](diagram-creator/README.md), diagrams of the tables in Architecture, for a presentation | Nothing. For your own data: the plugin `tenant.architecture` |
| `bar` | [The title bar in the look of servr](bar/README.md) | Nothing |
| `torch-light` | [The colors and the typeface of servr](torch-light/README.md) | Nothing |
| `toasts` | [Shows notifications of other plugins](toasts/README.md) | Nothing |

## Configuration files

Write a file into the configuration folder of the Pi. If you start Pi Roam with `--pi` or `--dir`, add that option to `pi-roam paths`. Its line `config` names the folder. If a service sets `XDG_CONFIG_HOME` for the server, set it for the command too. A changed file counts without a restart. The page of each plugin has an example.

Write no key into these files. A file names a variable of the server, or another file that holds the key. A new variable counts from the next start of Pi Roam.

| File | Without it |
| --- | --- |
| `tenant.kit.json` | No agent can run a shell command. [Write it before you install `kit`](kit/docs/set-up.md) |
| `tenant.architecture.json` | [`architecture`](architecture/docs/reference.md#the-configuration-file) keeps its database in the data folder of the Pi |
| `tenant.jira-board.json` | [The page of `jira-board`](jira-board/docs/set-up.md) shows only how you write it |
| `tenant.issues-to-jira.json` | [`issues-to-jira`](issues-to-jira/README.md#set-it-up) reads only public repositories at `github.com` |
| `tenant.hc-start.json` | [`hc-start`](hc-start/README.md) offers a shell and the agents that it knows and finds |
| `tenant.hc-window.json` | [`hc-window`](hc-window/docs/change-the-window.md#change-the-list-of-the-pages) lists all pages. **Edit Pages** in the window writes the file |
| `tenant.hc-files.json` | [`hc-files`](hc-files/README.md) compares with the default branch of `origin`, else with `main`, `master`, `develop`, or `trunk` |
| `tenant.worktrees.json` | [`worktrees`](worktrees/README.md) uses `~/.herdr/worktrees` |
| `tenant.owner-tasks.json` | [`owner-tasks`](owner-tasks/README.md) asks the program for the tasks on port 18766 |
| `tenant.artifacts.json` | [`artifacts`](artifacts/docs/reference.md) looks for `artifactr`, `servr`, and the folder of tenant-pi |
| `tenant.configuratr.json` | [`configuratr`](configuratr/docs/set-up.md) looks for `servr`, `artifactr`, and the folder of tenant-pi |
| `tenant.servr.json` | [`servr`](servr/docs/set-up.md) looks for `servr`, `artifactr`, and the folder of tenant-pi |
| `tenant.docsite.json` | [`docsite`](docsite/docs/reference.md) shows the repositories in `~/git`. `issues-to-jira` cannot write a document from a ticket |
| `tenant.tutorial-maker.json` | [`tutorial-maker`](tutorial-maker/README.md) uses `~/tutorials/videos` |
| `tenant.memory.json` | [`memory`](memory/docs/set-up.md) takes the connection of your agents |

Each other plugin of [the list](#the-plugins) has no configuration file. If a page does not find hc although it runs, see [where the window looks for hc](hc-window/docs/develop.md#where-it-looks-for-hc).

## What replaces what

If you know the Herdr window or servr, find its parts here.

| Part | Plugin |
| --- | --- |
| Herdr: spaces, tabs, and splits | `hc-window` |
| Herdr: terminal pane | `hc-terminal` |
| Herdr: chat pane. servr: `/chat` | `hc-chat` |
| Herdr: overview of the agents | `hc-agents` |
| Herdr: menu for a new tab, and the actions of a terminal | `hc-start` |
| Herdr: role models, machines, worktrees | `hc-roles`, `hc-machines`, `worktrees` |
| Herdr: files, changes, and timeline | `hc-files` |
| Herdr: to-do panel, scratch page of the editor | `todos`, `notes`. Each has its own data |
| Herdr: owner rail, quota meters, signal toasts | `owner-tasks`, `quota`, `toasts` |
| Herdr: artifacts and Walkr panels. servr: Artifactr | `artifacts` |
| servr: Configuratr, Memory | `configuratr`, `memory` |
| servr: Travelr, Walkr | `servr` |
| servr: header, colors and typeface | `bar`, `torch-light` |

These things are only in Herdr:

- the Neovim editor, each other way to edit a file, and the commit of changes
- more than one picture in a message, and a picture for an agent on another machine
- the folders, changes, and worktrees of another machine
- the removal of a worktree with force
- a sound while no page of Pi Roam is open
- themes, layouts, and mods of the window

Only servr has the upload of a snapshot and the links to other hosts in Configuratr. Only servr shows memories of systems other than OpenViking.

## Try it

[Try the plugins in a test Pi](docs/try.md) has the steps.
