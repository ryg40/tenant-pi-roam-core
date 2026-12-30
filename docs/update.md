# Update Pi Roam

This page shows how you update an installed core edition to a newer release, and what you must save before. The steps hold for a clone of `core-v0.2.2` or newer. For `core-v0.2.1` or older, start with [a new clone](#update-from-core-v021-or-older).

`core-v0.7.0` is the next version after `core-v0.6.0`.

## Save your data

Warning: the update deletes old builds in the program folder with all that is in them. Move your own files out of `~/.local/share/pi/install` first. On macOS the folder is `~/Library/Application Support/Pi/Install`. On Linux, if `XDG_DATA_HOME` is an absolute path, the folder is `$XDG_DATA_HOME/pi/install`.

Warning: when you update from `core-v0.3.0` or older, first [copy the data of each Pi](branches.md#go-back-to-the-build-before). The new version changes the search index, and an older version deletes it. Without the copy, a later return to the older version loses the search in archived sessions.

Warning: send or copy each answer that you typed to a question of an agent. When you update from `core-v0.6.0` or older, the reload after the update deletes it. A newer version keeps it only when the browser can store it.

## Install the new version

Warning: the update can switch off a `jira-board` that you installed yourself. Each session that starts then gets the Jira token of the server. If you use that board, run this command before step 1. If you start Pi Roam with `--pi` or `--dir`, add that option:

```sh
pi-roam plugin on tenant.jira-board
```

1. In your clone, get the new release, build it, and install it. Write its tag in place of `core-vX.Y.Z`:

	```sh
	git fetch origin tag core-vX.Y.Z
	git switch --detach core-vX.Y.Z
	sh scripts/fork-build.sh
	sh scripts/fork-install.sh local
	```

2. If you used `jira-board` of 0.5.0 with a real Jira, follow [Update from version 0.5.0](../plugins-local/jira-board/docs/set-up.md#update-from-version-050) now, in place of steps 3 and 4.
3. Restart Pi Roam in the way that you start it:

	- **You gave the Jira token by hand.** Use [the line that asks for the token](../plugins-local/jira-board/docs/set-up.md#give-the-token-to-the-server). After a plain `pi-roam restart`, the Jira board has no token.
	- **A service runs `pi-roam server`.** Restart that service. `pi-roam restart` would start the server outside of the service and without its options.
	- **All others.** Run this command. If you start Pi Roam with a variable before the command, or with `--pi` or `--dir`, write that here too:

		```sh
		~/.local/bin/pi-roam restart
		```

4. Reload each open page of Pi Roam. A page from before the restart cannot start or resume an agent.

The restart also updates the plugins that are part of Pi Roam.

If Pi Roam now opens the window of the terminals and you want Home, choose Home under **Start app** in **Preferences**. An update changes this page at most once.

## Update the plugins that you installed yourself

Warning: `artifacts` and `docsite` now run the scripts of an HTML page as soon as you open it. Open only pages that you trust.

Run the `plugin remove` and `plugin install` commands that the install printed before the line `# Not in a Pi yet`. They are for the plugins that you have. The commands after that line are first installs, and an update needs none of them. Read [what each plugin needs](plugins.md#installed-with-a-command) before you run one.

The install prints no such commands for a Pi that you start with `--dir`. For each plugin there that is in the list [Installed with a command](plugins.md#installed-with-a-command), run `pi-roam plugin remove` with its old folder, and then `pi-roam plugin install` with its new one. Add `--dir` with its folder to both. [Plugins of a build](branches.md#plugins-of-a-build) says where these folders are.

Until you run the commands, the Pi keeps the old version of these plugins.

If you use `phone-desk`, run its two commands right after the restart. Until then, the Android app shows no chats, and your answers to questions do not go out.

Some plugins that you had to install before are part of Pi Roam now, such as `jira-board` and `tutorial-maker`. Pi Roam uses its own copy of them. Their data and settings stay, and each one stays on or off as it was. You can leave the old copy where it is.

## Update hc

The update leaves your hc as it is, because terminals run in it. When the install names a newer hc than yours, run this in a shell that is not in hc. On a Mac with Apple silicon, write `hc-darwin-arm64` in place of `hc-linux-x64`. Your terminals go on:

```sh
~/.local/bin/hc update --from "${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core/hc/hc-linux-x64"
```

## Update from core-v0.2.1 or older

A clone of `core-v0.2.1` or older has another history. Start with a new clone.

1. [Save your data](#save-your-data).
2. Rename the folder of the old clone.
3. Make a new clone, build it, and install it with the commands of [Install](../README.md#install).
4. Do steps 3 and 4 of [Install the new version](#install-the-new-version). Your sessions, sign-ins, and settings stay.
5. Delete the old clone.

## Notes on old versions

- If you use `core-v0.2.2`, update. `core-v0.2.3` changed how text is shown on a terminal.
- Nobody can install `core-v0.2.3` or an older version for the first time any more, because the installer at `pi.dev` changed.
