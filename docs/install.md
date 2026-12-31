# Build and install

This page shows how you build Pi Roam from a checkout, and install it on this computer or on others over SSH. For the core edition on this computer, the [README](../README.md) of a core release and [Update Pi Roam](update.md) have the shorter way. In each other checkout, that README is `README.core.md`. [Install reference](install-reference.md) lists the folders and what a build takes.

## Before you begin

- Commit your changes. The build is of the commit `HEAD` and refuses a tree that is not clean.
- Put these programs on `PATH`: Node 26.15.1 or newer with its `npm`, `git`, `jq`, `curl`, `tar`, `unzip`, `ar`, and `c++`. For the core edition on Linux x64 also `cc` and `xz`, and on a Mac with Apple silicon `cc`.
- For an install over SSH, also `rsync` on both computers, and `perl` on this one.
- Connect to the network. The first build in a clone of a release also fetches the history of upstream.

Warning: the official command `curl -fsSL https://pi.dev/roam/install.sh | sh` replaces the fork with upstream Pi Roam. Update a computer only with `fork-install.sh`.

Warning: an install can delete files and data on a computer that has a Pi Roam already, also that of upstream. First [save your data](update.md#save-your-data) there, and come back.

Warning: the copy to an SSH host deletes each file of your own in `pi-roam/stable/files/` of `~/.cache/tenant-pi-roam/channel` or `channel-core` there, without a message.

## Build and install one edition

A checkout of a core release builds the core edition. Each other checkout builds the full edition. To get the core there, add `--edition core` to both scripts, before the names of the computers.

1. Run the commands in the root of the checkout. One time in each clone, set up the remotes. The build reads from the remote `upstream`.

	```sh
	sh scripts/setup-remotes.sh
	```

2. Build for Linux and macOS:

	```sh
	sh scripts/fork-build.sh
	```

	If the build fails, repair the cause and build again. The next step can otherwise install an older build.
3. Install on this computer, on others, or on both. Name only the computers that you want:

	```sh
	sh scripts/fork-install.sh local <ssh host>
	```

4. On each computer, start the new version. The install restarts nothing.

	- **For a first install,** follow [First start](first-start.md), in the full edition only up to step 5.
	- **For an update,** do steps 2 to 4 of [Install the new version](update.md#install-the-new-version).

5. On each computer, bring the plugins of the build into the Pi:

	Warning: before you install `kit`, write [its configuration file](../plugins-local/kit/README.md#configuration). Without it, no agent of this Pi can run a command.

	- **For a first install,** run the commands that the install printed, only for the plugins that you want. If you start Pi Roam with `--pi` or `--dir`, add that option.
	- **For an update,** follow [Update the plugins that you installed yourself](update.md#update-the-plugins-that-you-installed-yourself).

## Replace the other edition

A home folder holds one edition. An install of the other one is refused, and upstream Pi Roam counts as the edition `full`. To replace it, build the new edition, and give the option before the computer:

```sh
sh scripts/fork-build.sh --edition core &&
    sh scripts/fork-install.sh --edition core --replace-edition local
```

Then do steps 4 and 5 of [the install](#build-and-install-one-edition).

## Install into another home folder

This way is for a test. Build the edition first. Give a full path, or a path below the home folder of the user:

```sh
sh scripts/fork-install.sh --edition core --home <folder> <ssh host>
```

Warning: before the first start, write a port of its own into the `pi.json` of this Pi. The install prints the place. Without it, the Pi also takes port 8799, and `--port` counts for one start only.

Such an install brings no hc, because hc belongs to the account.

## If a build or an install stops

The install checks the build, the edition, and the paths before it changes Pi Roam. Repair the cause, and run the same command again.

| What stops it | What you do |
| --- | --- |
| A lock `.lock` | Wait for the other build or install. If none runs, for example after a power loss, run the command that the message prints. The scripts never remove a lock because of its age |
| The last install did not end | Run the same install again. It repairs the home folder. The other edition needs `--replace-edition` |
| The channel folder on an SSH host is a link or holds other files | Move the link or the files away. The copy deletes what is not of the build |
| The channel folder on an SSH host holds `hc`, and you install a core release from before hc | `ssh <host> 'mv ~/.cache/tenant-pi-roam/channel-core/hc ~/hc-of-the-channel'` |
| A folder on the way is a link, and others can write there | Each folder on the way must belong to you or root, without the write right for a group or others. Use `chmod go-w <folder>`. A folder with the sticky bit, such as `/tmp`, may have that right |
| A link leads to no folder | Connect the disk |
| A path in the program folder that no install has | Move the path away, or the whole folder of its build. The message says which |
| `~/.local/bin/pi-roam` is a link to another program | Move the link away. The unpacked plugins stay, and the next install uses them |
| The source of the `pi-env` daemon changed | Build the daemons from this source for all eight systems. The message names the comparison |
| The installer at `pi.dev` is not the known one | Take a newer release, or [take the new hashes](sync-upstream.md#write-the-new-base) in the development repository |

If you stop an install over SSH, or the connection breaks, the install on the host can go on. Start no build there before `~/.local/share/tenant-pi-roam/.lock` on the host is gone. While a copy to another computer runs, start no build here, because no lock guards the channel folder on this side.

## Move a folder to another disk

The home folder, `~/.local`, or the data folder of Pi can be behind a link. The install follows it and prints the real folders. A Pi keeps the old path of each plugin, so do these steps when such a folder is in use:

1. While Pi Roam runs, run `pi-roam plugin remove <old folder>` for each plugin that you installed yourself. `pi-roam plugin sources` lists them.
2. Stop Pi Roam, and move the folder.
3. Start Pi Roam, and install the plugins again from their [new folders](install-reference.md#plugins-of-a-build).

If you have more than one Pi, do each step for all of them.

After the move, `plugin remove` finds a plugin under neither path.

## Remove it

Follow [Remove Pi Roam](remove.md). For the full edition, write `channel` in place of `channel-core` in the first line of its block.
