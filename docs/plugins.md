# The plugins of the core

This page lists the plugins of the core edition: which are part of Pi Roam, which you install yourself, and what each one needs. [The plugins of this fork](../plugins-local/README.md) says what each one does.

## Part of Pi Roam

Each Pi has these plugins from its first start. An update of Pi Roam updates them. If you installed one of them with a command before, [Pi Roam uses its own copy now](update.md#update-the-plugins-that-you-installed-yourself).

| Needs | Plugins |
| --- | --- |
| Nothing more | `architecture`, `diagram-creator`, `notes`, `todos`, `bar`, `torch-light`, `toasts`, `useful-prompts`, `tutorial-maker` (Video Creator) |
| Git | `worktrees` |
| Git, and a repository in `~/git` or in [a folder that you name](../plugins-local/docsite/docs/reference.md#the-setting) | `docsite` (Docsite-Internal) |
| tenant-pi | `artifacts` (Artifactr), `configuratr`, `quota`, `servr` (Travelr and Walkr) |
| hc | `hc-agents`, `hc-files`, `hc-machines`, `hc-start`, `hc-terminal`, `hc-window`, `mark-up` (the image editor of the chat) |
| hc and `python3` | `hc-chat` |
| Jira Cloud, Jira Data Center, or nothing for the demo | `jira-board`. It is off until you switch it on |
| The same as `jira-board`, and that plugin | `issues-to-jira`. It is off until you switch it on |

Warning: `artifacts` and `docsite` run the scripts of an HTML page as soon as you open it. Open only pages that you trust: [Artifactr](../plugins-local/artifacts/docs/protection.md), [Docsite-Internal](../plugins-local/docsite/docs/protection.md).

`docsite` and the four plugins for tenant-pi show nothing until they have what they need. [Pages that wait for tenant-pi](#pages-that-wait-for-tenant-pi) says when their entries appear.

This release brings hc for Linux x64 and for a Mac with Apple silicon. For another system, [get hc](first-start.md#get-hc) yourself.

## Pages that wait for tenant-pi

An owner gets the entries of these pages within half a minute after the plugin finds what it needs. Pi Roam needs no restart, and an open page no reload.

| Page | Has an entry when |
| --- | --- |
| Artifactr, Configuratr, Travelr, Walkr | The plugin finds tenant-pi in one of the places of the next list |
| Artifactr, Travelr, Walkr | Also when the configuration of servr names another computer with the data |
| Quota | A status line of tenant-pi has written a reading |
| Docsite-Internal | At least one repository is in its folders |

Quota finds readings only in `~/.cache`, also when `XDG_CACHE_HOME` names another folder, and for Codex only those of its default profile.

The plugins for the first row look for tenant-pi in this order:

1. The configuration file of the plugin. `tenant.servr.json` and `tenant.configuratr.json` name the folder `packages/servr` of tenant-pi. `tenant.artifacts.json` names the program `artifactr`.
2. The program `servr` or `artifactr` in `PATH` or `~/.local/bin`.
3. The folder of tenant-pi that a profile names in `~/.pi/profiles/<name>/settings.json`. The profile that changed last counts first. This works also when you left out the module `servr` at the install of tenant-pi.

The address of a page opens it also without an entry. It then says what is missing.

### Install tenant-pi first

If you want tenant-pi, install it before Pi Roam. With Bash or Zsh as the shell, its install sets up the command `pi` for your profile. The install of Pi Roam leaves that command as it is.

If Pi Roam is there already, it may have made [its own command `pi`](hc-and-pi.md#pi-for-the-terminal) in `~/.local/bin`. With Bash or Zsh, the install of tenant-pi then stops with `refusing to replace` and the path of that command. It makes no profile. Do this instead:

1. In the clone of tenant-pi, run its install without the shell setup:

	```sh
	./install.sh --shell none
	```

2. Read "First start" in `INSTALL.md` of tenant-pi. It has a notice about the login tokens that the meters send. Then start Pi by its full path and with your profile, as that section says.

With `--shell none` you get the profile, and the pages in Pi Roam find tenant-pi through it. You do not get a command with the name of your profile, or the command `pi-core`. The install leaves your command `pi` as it is. `pi` starts the Pi that your shell finds first, and that one can open another profile.

## Installed with a command

The install prints the command for each of these plugins after the line `# Not in a Pi yet`. Run only those of the plugins that you want. `--pi <name>` takes another Pi than `default`, and `--dir <folder>` takes a Pi in a folder of its own. For a plugin that you have, follow [the update of these plugins](update.md#update-the-plugins-that-you-installed-yourself).

Warning: without tenant-pi and its configuration file, `kit` refuses each command of each agent. Leave `kit` out then.

| Needs | Plugins |
| --- | --- |
| hc, `python3`, and the plugins `hc-agents` and `hc-chat` | `phone-desk` |
| hc and tenant-pi | `hc-roles` |
| tenant-pi | `kit` |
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
