# Install reference

This page lists the folders of a build and of an install, what a build takes from outside, and what an install changes. [Build and install](install.md) has the steps.

## Folders

| Folder | Holds |
| --- | --- |
| `~/.cache/tenant-pi-roam/channel`, here and on each SSH host | The build of the full edition. Another folder can be the last argument of `fork-build.sh`, and `--channel` of `fork-install.sh` |
| `~/.cache/tenant-pi-roam/channel-core` | The build of the core edition |
| `pi-roam/stable/` in a channel folder | Pi Roam, in the layout of the download server of upstream |
| `plugins/` in a channel folder | One archive with the plugins, without tests. The file `list` has the edition, the source commit, the SHA-256 of the programs, and the names of the plugins |
| `hc/` in `channel-core` | [The program hc](hc-and-pi.md#the-program-hc), its licenses, and `install.sh` |
| `~/.local/share/pi/install`, on Linux with an absolute `XDG_DATA_HOME` `$XDG_DATA_HOME/pi/install`, on macOS `~/Library/Application Support/Pi/Install` | The installed builds. The links `current` and `previous` name the last two |
| `~/.local/share/tenant-pi-roam` | `edition` with the edition of this home folder, and `plugins/` with the plugins of each build. An install without the file `edition` counts as `full` |

A build replaces only its own files in the channel folder. The `sha` in the manifest of a core build is the commit of the reduced tree. The commit of the source is in `list`.

## Folders of the Mac apps

| What | Full edition (`Pi Roam Dev.app`) | Core edition (`Pi Roam Core.app`) |
| --- | --- | --- |
| Sessions, sign-ins, uploads, runtime copies | `~/Library/Application Support/Pi` | `~/Library/Application Support/Pi Roam Core` |
| Logs | `~/Library/Logs/Pi` | `~/Library/Logs/Pi Roam Core` |
| Cache | `~/Library/Caches/Pi` | `~/Library/Caches/Pi Roam Core` |
| Settings and plugins of the Pis | `server/` and `plugins/` in `~/.config/pi` | `server/` and `plugins/` in `~/.config/pi-roam-core` |
| Web data and choices of the app | In `~/Library`, under `com.earendil.pi-roam.dev` | In `~/Library`, under `com.earendil.pi-roam.core` |
| Port of the default Pi | 8799 | 8861 |

- An app shows the Pis of this Mac only. A running Pi of upstream can list others. To open a server at an address, open it in Safari, and choose **File → Add to Dock**.
- An app stands beside `Pi Roam.app` of upstream, with [its own name and bundle id](../apps/roam-mac/README.md#variants). It is signed ad hoc and not notarized, so build it on the Mac that uses it.
- With `--edition core`, `desktop-install.sh` also installs [hc and the command `pi`](hc-and-pi.md) when your account has none.

Both editions share these parts:

- **What you write for the agents.** These are `AGENTS.md`, `mcp.json`, `skills/`, and `prompts/` in `~/.config/pi`. An MCP server in this `mcp.json` also starts in the core.
- **The rules of the administrator,** in `/Library/Application Support/Pi`.
- **Uploads on another machine** that a session works on, and the program `pi-env` there.
- **The service `pi-env` of this Mac.** Do not install it from the core, because it has one folder and one name for both.
- **The macOS Keychain,** only when you choose it as the vault. Each vault has its own item, but all have the service name `works.earendil.pi.vault`.

## Build numbers

The number of a build is the commit time of `HEAD` in UTC, to the minute. A core build has one more `0` at its end. Two commits of one minute get the same number, and the installer then keeps the files that it has. Build only commits that are at least one minute apart.

## What the build takes

- `scripts/upstream-build` names the installer and the `pi-env` daemons of upstream by their SHA-256. Each build loads the daemons new.
- The daemons fit only while `packages/env` has the source of that build of upstream. `fork-build.sh` names the few files that may differ, because no daemon contains them. At each other difference it stops.
- `fork-install.sh` loads the installer from `pi.dev` one time and keeps the copy in the channel folder. Later installs need no network until `scripts/upstream-build` names another hash.
- When upstream changes or removes one of these files, nobody can build an old release any more, or install it for the first time. Take a newer release then.

[Addresses that the build contacts](enterprise.md#addresses-that-the-build-contacts) has the whole list.

## What an install changes

`fork-install.sh` runs the installer of upstream with the local build as its source. It changes two things in the installer. The advice for the next upgrade names the commands of this fork. A newer build that is there does not stay, so an install also replaces a newer nightly build of upstream. An older build may not read what a newer one stored.

- The install keeps the build before, each build that runs, and the data of each Pi.
- A file `pi-roam` of another install becomes `~/.local/bin/pi-roam.before-fork`.
- The full edition brings no hc and no command `pi`. [hc and Pi of the core](hc-and-pi.md) says what the core does.

## Plugins of a build

The install unpacks the plugins to `~/.local/share/tenant-pi-roam/plugins/<build>/`. The links `current` and `previous` there name the last two builds. It installs no plugin into a Pi. It prints the commands for that, for each Pi of this home folder.

- A Pi stores the real path of a plugin and reads that folder in place, also when you install it through `current`. It gets the new plugins only with the printed commands.
- For an update, remove a plugin from its old path before you install the new one. The Pi refuses two folders with one plugin name. `plugin remove` keeps the data of the plugin.
- An install deletes the plugin folders of older builds that no Pi of this home folder uses. It does not see [a Pi that you start with `--dir`](update.md#update-the-plugins-that-you-installed-yourself).

Warning: keep nothing of your own in `~/.local/share/tenant-pi-roam/plugins/`. The install can delete it.

## The folder of pi-env

The install checks the folder `pi-env/<version>` in the program folder, before and after the installer of upstream runs. It is right when each program has the SHA-256 of the build, each launcher is [the one of the core](radius.md#the-program-pi-env), and nothing else is in it.

- The install moves each other folder to `pi-env/.aside-<version>.<letters>/<version>` and prints this path. Look at it, then delete it yourself. The removal of Pi Roam deletes it too.
- An update from a core without the launcher moves the folder aside one time. A daemon that runs goes on.
- The folder of another version stays as it is and is not checked, because this build has no hash for it. The installer of upstream deletes it when no build needs it.
- A change after the install stays until the next install.
