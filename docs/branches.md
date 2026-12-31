# Branches and builds

This repository is a fork of [Pi](https://github.com/earendil-works/pi). It changes Pi and Pi Roam (`apps/roam`), and still takes the releases of upstream. This page says which branch and which edition holds what, and which page has the steps for your task.

| You want to | Read |
| --- | --- |
| Bring a change in | [Bring in a change](change-the-fork.md) |
| Check a plugin, try it, or install it from a checkout | [Check, try, and install a plugin](check-a-plugin.md) |
| Decide which edition gets a plugin | [Choose the edition of a plugin](choose-an-edition.md) |
| Make and publish a release | [Make a release](release.md) |
| Make the repository for the releases of the core | [Set up a repository for releases](new-release-repository.md) |
| Take over a new version of upstream Pi | [Take over a new version](sync-upstream.md) |
| Build and install a version | [Build and install](install.md) |

## Branches and remotes

There are two kinds of repositories. The development repository has the branch `local-dev` with the whole history. A release repository has one branch of snapshots and no `local-dev`. [Git remotes](remotes.md) describes the remotes, and [secret handling](secret-handling.md) the scan that guards each commit and push.

| Name | Kind | Holds | Rule |
| --- | --- | --- | --- |
| `local-dev` | Branch | The history of upstream and each change of this fork | You build and install from it. Host values stay in the ignored folder `.local/` |
| `topic/<name>` | Branch | One change | Merge it into `local-dev` with `--no-ff`, then delete it |
| `sync/<tag>` | Branch | The merge of one release of upstream | As for `topic/<name>` |
| `portable`, `portable-vX.Y.Z` | Branch, tag | The snapshots of the full edition | Only `scripts/promote.sh` makes them, when a person starts it |
| `portable-core`, `core-vX.Y.Z` | Branch, tag | The snapshots of the core edition | Only `scripts/promote.sh --edition core` makes them, when a person starts it. Nobody works on this branch |
| `origin` | Remote | The repository from which you cloned. For development, the private one with `local-dev` | You push development there |
| `upstream` | Remote | Upstream Pi | Fetch only, one release at a time, with `scripts/fetch-upstream.sh` |
| `shared`, `shared-core` | Remote | The release repository of each edition | Optional. Each one takes only its own edition |

The tags of upstream are in `refs/upstream/tags/`, never in `refs/tags/`. `scripts/upstream-base` names the one that `local-dev` merged last.

## Editions

`local-dev` gives two editions. Each has its own snapshots, tags, and remote.

| Edition | Holds |
| --- | --- |
| `full` | `local-dev` without the paths of `scripts/editions/local-only.txt`: Pi Roam and each plugin of this fork |
| `core` | The full edition without the paths of `scripts/editions/core.txt`, for a reader outside: Pi Roam with built-in plugins, an archive with the other plugins of the core, Pi for the terminal, and hc |

No part of the core starts, lists, or configures Claude Code or Antigravity CLI (`agy`), and none is for their accounts, hooks, and quotas. Pi keeps all its model providers, also Anthropic and Google. In a plugin, only `harnesses.ts` and the files that only it imports name these two programs. The core has `harnesses.core.ts` in its place. `HARNESSES.md` in the folder of a plugin says what the full edition has more. `scripts/editions/core-allow.txt` names each place in the core that still holds one of the names, with the reason.

[The core edition](core-edition.md) lists the files that decide this, and [its checks](checks-of-the-core.md) explains what stops a release.

### Promotion

`scripts/promote.sh` makes a snapshot of `local-dev`, checks it, and writes the release branch and its tag. [Make a release](release.md) has the steps.

### Off in the core

[Parts that are off](core-edition.md#parts-that-are-off) lists what the core has but switches off, such as the plugins for Jira.

### Plugins that the core has built in

[Built-in plugins](core-edition.md#built-in-plugins) says which plugins are inside Pi Roam in the core, and what this changes for an installed copy.

## CI of the core

[Workflows](checks-of-the-core.md#workflows) lists those of the core, and [the update of a package](change-the-fork.md#update-a-package) says what you do with a pull request of Dependabot.

## Local changes to upstream files

[Local changes to upstream files](upstream-changes.md) lists each changed file of upstream with the reason.

## Local plugins

`plugins-local/` holds the plugins of this fork for Pi Roam, one folder for each. [Check, try, and install a plugin](check-a-plugin.md) has the commands. The edition `core` means both editions, and `full` only the full one.

| Plugin | Edition | What it does |
| --- | --- | --- |
| `hc-agents` | core | The agents of each machine by status, live, with links to their terminal and chat, and a sound and a notice when one needs you or is done |
| `quota` | core | What is left of each AI subscription, read only |
| `artifacts` | core | Artifactr: the stored pages of servr, with previews, archive, restore, and delete, and the Walkr sessions that wait |
| `hc-chat` | core | Commandr: an inbox and the live chat of each agent of hc, and the chat of a project in Coding |
| `hc-terminal` | core | A live terminal of hc in a page |
| `configuratr` | core | The set-up of the agents of this machine: skills, extensions, roles, settings, and accounts |
| `owner-tasks` | core | The open tasks of each coordinator for the owner, with answers, and notices about them. The tasks come from the full edition of tenant-pi |
| `kit` | core | The rules, report form, skills, and memory search of an installed tenant-pi in the sessions of Pi Roam. It needs its configuration file before the install |
| `hc-start` | core | Starts an agent or a program in a terminal of hc, and moves, renames, and closes terminals and tabs |
| `memory` | core | The memories of OpenViking, with a search, read only |
| `hc-files` | core | The folder of a terminal: its Git changes, files, and prompts, read only |
| `architecture` | core | An inventory in tables, such as hardware, apps, and accounts, with saved views, links, and an import, for owners |
| `bar` | core | The title bar in the look of servr, with one button for the other pages |
| `hc-roles` | core | The role models of a space, and the start of a coordinator with them |
| `hc-window` | core | The spaces, tabs, and splits of hc as one page, the team of a space, and the projects in Coding |
| `todos` | core | The to-do list of each project, with due dates |
| `notes` | core | One Markdown note for each project, shared by its worktrees |
| `hc-machines` | core | The machines of hc: their state, version, and agents, and a connection to a new one over SSH |
| `phone-desk` | core | The addresses for the phone app: open questions, agents, answers, and the chats of the coordinators, for owners only |
| `worktrees` | core | The Git worktrees of a project: their state, a new one, and the removal of a clean one that nothing uses |
| `issues-to-jira` | core | The issues of your repositories with their Jira tickets: link one, or make a ticket, an issue, or a document |
| `jira-board` | core | A Jira board as a page, with a chat and prompts for a ticket, and a demo that needs no Jira |
| `tutorial-maker` | core | Video Creator: the storyboard and the timeline of tutorial videos, for owners |
| `diagram-creator` | core | Diagram Creator: diagrams of the tables in Architecture in three levels of detail, with an export as SVG and PNG, for owners |
| `servr` | core | Travelr, read only, and Walkr of servr, for owners only |
| `docsite` | core | Docsite-Internal: the documents of each repository on this computer, with a search, read only, for owners |
| `useful-prompts` | core | Prompts for an agent, with your own stars, and the Prompt Builder, which makes one text of a request and the prompts that fit |
| `mark-up` | core | Marks up a picture in the message box of `hc-chat`: cut, move, turn, mirror, box, arrow, words, and crop |
| `torch-light` | core | The colours and the typeface of servr for Pi Roam, with a choice for each person |
| `toasts` | core | Notifications from other plugins at the top right of each page |

## Terms of upstream

Upstream Pi has a Google sign-in client for the Google AI Ultra plan, and says that a fork must register its own. This fork removed the client from Pi and Pi Roam, so neither offers the plan. The other ways to use Google models stay. If your saved or default model is of that plan, Pi warns you and takes another one. The stored sign-in stays until `/logout`.

To offer the plan again, register your own client at Google, and let `ModelRuntime.create` add `googleAiUltraProvider(<client>)` of `packages/ai` to its providers. Keep the secret out of the tree.

## Radius

This fork does not contact Radius, the hosted service of the makers of Pi. [Radius is not in this fork](radius.md) says what Pi and Pi Roam refuse.

### What the Radius checks do not see

[The limits of the checks](radius.md#what-the-checks-do-not-see) lists the requests that can still go there.

### The program pi-env

In the core, [a launcher](radius.md#the-program-pi-env) refuses the commands of this program that contact Radius.

### Upgrade a computer that used Radius

Warning: a computer that was added to Radius stays connected after an update. [Take it off Radius](leave-radius.md), if you can before the update.

## Build and install

[Build and install](install.md) has the steps for this computer and for others over SSH. [Install reference](install-reference.md) lists the folders and what a build takes.

### The program hc

The core edition brings hc, which holds the terminals. [The program hc](hc-and-pi.md#the-program-hc) says how it gets onto a computer.

### Check a computer

[Check a computer](check-a-computer.md) explains `scripts/fork-doctor.sh`, which names each fault of a set-up.

### A window on the desktop

[Give Pi Roam a window](desktop-window.md) has the steps for Linux and for a Mac.

#### Pi Roam Core beside the full edition

The Mac app Pi Roam Core has Pis of its own. [Pi Roam Core on a Mac](mac-core.md) says what you update first and how you remove it. [Folders of the Mac apps](install-reference.md#folders-of-the-mac-apps) says what it shares with the full edition.

### Pi for the terminal

[Pi for the terminal](hc-and-pi.md#pi-for-the-terminal) describes the command `pi` of the core.

### Plugins of a build

[Plugins of a build](install-reference.md#plugins-of-a-build) says where the install puts them, and how a Pi gets the new ones.

### Go back to the build before

Warning: a build from before 1.12 deletes the search index of 1.12. [Go back to the build before](go-back.md) has the copy that you make before the update, and the way back.
