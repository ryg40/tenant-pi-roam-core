# Update Pi Roam

This page shows how you update an installed core edition to a newer release, and what you must save before. The steps hold for a clone of `core-v0.2.2` or newer. For `core-v0.2.1` or older, start with [a new clone](#update-from-core-v021-or-older).

`core-v0.8.0` is the next version after `core-v0.7.0`.

## Save your data

Warning: the update deletes old builds with all that is in them. It can also delete answers that you typed, and the search in archived sessions after a return to an older version.

Do these steps in this order, while the old version still runs. If you start Pi Roam with `--pi` or `--dir`, use the same option on each `pi-roam` command of this page.

1. Move your own files and links out of these two folders:

	- The program folder is `~/.local/share/pi/install`. On Linux, if `XDG_DATA_HOME` is an absolute path, it is `$XDG_DATA_HOME/pi/install`. On macOS it is `~/Library/Application Support/Pi/Install`.
	- The plugin folder is `~/.local/share/tenant-pi-roam/plugins`.

2. Send or copy each answer that you typed to a question of an agent. When you update from `core-v0.6.0` or older, the reload after the update deletes it. A newer version keeps it only when the browser can store it.
3. Copy each text that you still need from the page **Useful prompts**: your request, and each prompt that you changed there. The reload after the update deletes them.
4. In your chats, wait until each picture and each change in **Mark up** is on the Pi. If the browser could not save a text that you did not send, copy that text. The reload loses all three.
5. If your token for Jira Cloud has scopes and you use a project of Jira Service Management, make a new token. Give it the scopes of the old one and `write:servicedesk-request`. Then [use the new token](../plugins-local/jira-board/docs/set-up.md#use-a-new-token). Without this scope, Jira refuses each internal note, and the board sends nothing.
6. If you use a `jira-board` that you installed yourself, run this command. Otherwise the update can switch the board off, and each session that starts then gets the Jira token of the server.

	```sh
	pi-roam plugin on tenant.jira-board
	```

7. When you update from a version before 1.12, in the core `core-v0.3.0` or older, [copy the data of each Pi](go-back.md), and come back.

## Install the new version

1. In your clone, get the new release, build it, and install it. Write its tag in place of `core-vX.Y.Z`:

	```sh
	git fetch origin tag core-vX.Y.Z &&
	    git switch --detach core-vX.Y.Z &&
	    sh scripts/fork-build.sh &&
	    sh scripts/fork-install.sh local
	```

2. If you used `jira-board` of 0.5.0 with a real Jira, follow [Update from version 0.5.0](../plugins-local/jira-board/docs/set-up.md#update-from-version-050) now, in place of steps 3 and 4.
3. Restart Pi Roam in the way that you start it. This also starts it after a stop. If you stopped it by hand for the copy, add your options `--port`, `--host`, and `--public-host` again.

	- **You gave the Jira token by hand.** Use [the line that asks for the token](../plugins-local/jira-board/docs/set-up.md#give-the-token-to-the-server). If you also give keys for Issues to Jira by hand, use [its line](../plugins-local/issues-to-jira/docs/set-up.md#give-the-keys-to-the-server). After a plain `pi-roam restart`, the Jira board has no token.
	- **A service runs `pi-roam server`.** Restart that service. `pi-roam restart` would start the server outside of the service and without its options.
	- **All others.** Run this command. If you start Pi Roam with a variable before the command, write that here too:

		```sh
		~/.local/bin/pi-roam restart
		```

4. Reload each open page of Pi Roam. A page from before the restart cannot start or resume an agent.

The restart also updates the plugins that are part of Pi Roam.

If Pi Roam now opens the window of the terminals and you want Home, choose Home under **Start app** in **Preferences**. An update changes this page at most once.

## Update the plugins that you installed yourself

Warning: `artifacts` and `docsite` now run the scripts of an HTML page as soon as you open it. Open only pages that you trust.

Run the `plugin remove` and `plugin install` commands that the install printed before the line `# Not in a Pi yet`. They are for the plugins that you have. The commands after that line are first installs, and an update needs none of them. Read [what each plugin needs](plugins.md#installed-with-a-command) before you run one.

The install prints no such commands for a Pi that you start with `--dir`. Do this after each install, because a later one can delete the old folders:

1. Run `pi-roam plugin sources --dir <folder>`. It lists the plugins that you installed, with their folders.
2. For each one in a folder of an older build, run `pi-roam plugin remove <old folder> --dir <folder>`, and then `pi-roam plugin install <new folder> --dir <folder>`. [Plugins of a build](install-reference.md#plugins-of-a-build) says where the new folders are. In the core, leave out the [built-in plugins](core-edition.md#built-in-plugins).

Until you run the commands, the Pi keeps the old version of these plugins.

If you use `phone-desk`, run its two commands right after the restart. Until then, a phone app that uses it shows no chats. After an update from `core-v0.6.0` or older, your answers to questions do not go out either.

Some plugins that you had to install before are part of Pi Roam now: `artifacts`, `configuratr`, `docsite`, `quota`, and `servr` after `core-v0.7.0`, and `jira-board` and `tutorial-maker` before. Run no command for them. Pi Roam uses its own copy of them. Their data and settings stay, and each one stays on or off as it was. You can leave the old copy where it is.

## Update hc

The update leaves your hc as it is, because terminals run in it. When the install names a newer hc than yours, run this in a shell that is not in hc. On a Mac with Apple silicon, write `hc-darwin-arm64` in place of `hc-linux-x64`. Your terminals go on:

```sh
~/.local/bin/hc update --from "${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core/hc/hc-linux-x64"
```

## Update from core-v0.2.1 or older

A clone of `core-v0.2.1` or older has another history. Start with a new clone.

1. [Save your data](#save-your-data).
2. Rename the folder of the old clone.
3. Make a new clone, build it, and install it with the commands of [Install](../README.md#install). In a checkout that is no core release, `README.core.md` has them.
4. Do steps 3 and 4 of [Install the new version](#install-the-new-version). Your sessions, sign-ins, and settings stay.
5. Delete the old clone.

## Notes on old versions

- If you use `core-v0.2.2`, update. `core-v0.2.3` changed how text is shown on a terminal.
- Nobody can install `core-v0.2.3` or an older version for the first time any more, because the installer at `pi.dev` changed.
