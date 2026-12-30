# The plugins of the core

This page lists the plugins of the core edition: which are part of Pi Roam, which you install yourself, and what each one needs. [The plugins of this fork](../plugins-local/README.md) says what each one does.

## Part of Pi Roam

Each Pi has these plugins from its first start. An update of Pi Roam updates them.

| Needs | Plugins |
| --- | --- |
| Nothing more | `notes`, `todos`, `bar`, `torch-light`, `toasts`, `useful-prompts`, `tutorial-maker` (Video Maker) |
| Git | `worktrees` |
| hc | `hc-agents`, `hc-files`, `hc-machines`, `hc-start`, `hc-terminal`, `hc-window`, `mark-up` (the image editor of the chat) |
| hc and `python3` | `hc-chat` |
| Jira Cloud, Jira Data Center, or nothing for the demo | `jira-board`. It is off until you switch it on |
| The same as `jira-board`, and that plugin | `issues-to-jira`. It is off until you switch it on |

This release brings hc for Linux x64 and for a Mac with Apple silicon. For another system, [get hc](first-start.md#get-hc) yourself.

## Installed with a command

The install prints the command for each of these plugins after the line `# Not in a Pi yet`. Run only those of the plugins that you want. `--pi <name>` takes another Pi than `default`, and `--dir <folder>` takes a Pi in a folder of its own. For a plugin that you have, follow [the update of these plugins](update.md#update-the-plugins-that-you-installed-yourself).

Warning: without tenant-pi and its configuration file, `kit` refuses each command of each agent. Leave `kit` out then.

Warning: `artifacts` and `docsite` run the scripts of an HTML page as soon as you open it. Open only pages that you trust: [Artifactr](../plugins-local/artifacts/docs/protection.md), [Docsite-Internal](../plugins-local/docsite/docs/protection.md).

| Needs | Plugins |
| --- | --- |
| Git | `docsite` |
| hc, `python3`, and the plugins `hc-agents` and `hc-chat` | `phone-desk` |
| hc and tenant-pi | `hc-roles` |
| tenant-pi | `artifacts`, `configuratr`, `kit`, `quota`, `servr` |
| The full edition of tenant-pi for the tasks, and hc for the notices | `owner-tasks` |
| An OpenViking server | `memory` |

tenant-pi comes from [tenant-pi-core](https://github.com/ryg40/tenant-pi-core). The tested version is its tag `core/20261222-607a65f`.

The desktop window [tenant-herdr](https://github.com/ryg40/tenant-herdr) shows the same terminals. No plugin needs it.

## Switch a plugin on or off

Warning: before you switch `jira-board` off, [disconnect your Jira](../plugins-local/jira-board/docs/set-up.md#disconnect-your-jira). Otherwise each session that starts gets the token.

The Plugins page has a switch for each plugin. The commands take the name with `tenant.` before it. If you start Pi Roam with `--pi` or `--dir`, add that option:

```sh
pi-roam plugin off tenant.notes
pi-roam plugin on tenant.notes
```

A plugin that you switched off stays off after an update.

## The plugins for Jira

Nobody tried this release with a real Jira, so begin with a test project.

- **Only the board.** Try the [demo](../plugins-local/jira-board/README.md#try-it-without-jira) without Jira, or [set up your Jira](../plugins-local/jira-board/docs/set-up.md). Each page has the command that switches `jira-board` on.
- **Issues to Jira too.** First set up the board. Then [set up your issue trackers](../plugins-local/issues-to-jira/README.md#set-it-up).
