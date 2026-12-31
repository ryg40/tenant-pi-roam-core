# Remove Pi Roam

This page shows how you remove an installed core edition from a computer. Your sessions, sign-ins, and settings stay, and so does hc.

The Mac app Pi Roam Core is not part of this. It has [its own steps](mac-core.md#remove-the-app), which can delete its sessions and sign-ins.

1. If you want to delete your data too, run `pi-roam paths` and write down the folders that it names. Do this for each Pi, with its `--pi` or `--dir`. After the removal the command is gone.
2. Paste this block into a shell:

	```sh
	c="${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core"
	p=$(readlink ~/.local/bin/pi-roam)
	sh "$c/install.sh" --uninstall && [ ! -e ~/.local/bin/pi-roam ] &&
	  rm -r "$c" ~/.local/share/tenant-pi-roam &&
	  [ "$(readlink ~/.local/bin/pi)" = "${p%/bin/pi-roam}/node_modules/@earendil-works/pi-coding-agent/pi" ] && rm ~/.local/bin/pi
	```

The third line stops Pi Roam and removes the program. The next line removes the build and the plugin files, but only when the program is gone. The last line removes the command `pi`, but only when it is the link of this install.

If you answer no, or if another Pi of this install still runs, the block removes nothing.

The folder `~/.local/share/tenant.hc-start` stays too, with a few KB. It holds the extension that gives a Pi in a terminal its chat. If `XDG_DATA_HOME` is an absolute path, the folder is there in place of `~/.local/share`. When you have no Pi Roam any more, you can delete the whole folder.

The block leaves an hc in `~/.local/bin`, because terminals can run in it.
