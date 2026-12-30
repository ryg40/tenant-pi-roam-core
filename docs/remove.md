# Remove Pi Roam

This page shows how you remove an installed core edition from a computer. Your sessions, sign-ins, and settings stay, and so does hc.

The Mac app Pi Roam Core is not part of this. It has [its own steps](branches.md#pi-roam-core-beside-the-full-edition), which can delete its sessions and sign-ins.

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

The block leaves an hc in `~/.local/bin`, because terminals can run in it.
