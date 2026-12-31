# Go back to the build before

This page shows how you copy the data of a Pi before an update, and how you return to the older build.

Warning: a build from before 1.12 cannot read the search index of 1.12. At its start it deletes `server/search.sqlite` in the data folder and makes an empty one. The messages stay, but the search finds no archived sessions any more, also not after a new update. Only a copy of the data from before the update prevents this loss.

## Choose how you start Pi Roam

Find your row. Paste its two lines into bash or zsh, and use this terminal for each block of this page. If you have more than one Pi, do each block for all of them, and paste line 2 of each one first.

| You start | Line 1 | Line 2 | How you stop it | How you start it again |
| --- | --- | --- | --- | --- |
| `pi-roam` by hand | `roam() { ~/.local/bin/pi-roam "$@"; }` | `pi=(--pi default)` | `roam stop "${pi[@]}"` | Your usual command with all its options |
| `pi-roam` with `--pi` or `--dir` | As for `pi-roam` by hand | `pi=(--pi <name>)` or `pi=(--dir "<full path>")` | As for `pi-roam` by hand | As for `pi-roam` by hand |
| A service that runs `pi-roam server` | As for `pi-roam` by hand | The one that fits the options of the service | Stop the service | Start the service |
| `Pi Roam Core.app` | `roam() { "$HOME/Library/Application Support/Pi Roam Core/bin/pi-roam" "$@"; }` | `pi=(--pi <name>)`, for the first Pi `default` | [Stop the app and its Pis](mac-core.md#stop-the-app-and-its-pis) | Open the app, and switch on each Pi that you want |
| `Pi Roam Dev.app` | `roam() { r="/Applications/Pi Roam Dev.app/Contents/Resources/runtime"; "$r/node/bin/node" "$r/pi-roam/node_modules/@earendil-works/pi-roam/dist/pi-roam.js" "$@"; }` | As for the core app | As for the core app, with line 1 of this row | As for the core app |

On a Mac, `Pi Roam Dev.app`, `Pi Roam.app`, and `pi-roam` share their Pis. Stop all that you use, and update them or go back with them together. If your app is in another folder than `/Applications`, write that folder into line 1.

## Copy the data before the update

Do this before the first start of a build with 1.12.

1. Stop Pi Roam as your row says. A service that still runs can start the Pi during the copy, and the copy is then not whole.
2. For each Pi, paste its line 2 and then this block. It copies the data into a new folder:

	```sh
	(
	    set -eu
	    roam stop "${pi[@]}"
	    data=$(roam paths "${pi[@]}" | sed -n 's/^data  *//p')
	    [ -d "$data" ]
	    real=$(cd -P "$data" && pwd -P)
	    copy=$HOME/pi-data-${real##*/}-$(date +%Y%m%d-%H%M%S)
	    mkdir -m 700 "$copy"
	    cp -a "$real/." "$copy"
	    [ -z "$(find "$copy/server" -maxdepth 1 -type l)" ]
	    echo "The data of $real:"
	    echo "COPIED: $copy"
	)
	```

Warning: start the new build only when the last line is `COPIED:` with the folder, for each Pi. Without this line you have no good copy. An error stopped the block, or `server/` in the data folder is a link or holds one. Delete the unfinished folder, remove the cause, and paste the block again.

Now return to the page of your update. Leave Pi Roam stopped until that page starts it.

## Before you go back

Do this while Pi Roam still runs:

- **To a build without the start app.** In the core, choose Home under **Start app** in **Preferences**. Otherwise `/` opens the first app of the list.
- **To `core-v0.4.1` or older.** Send or copy each message that waits above the box of a chat after **Send after this turn**. The older version does not show it.

Then stop Pi Roam as [your row](#choose-how-you-start-pi-roam) says.

## Put the copy back

You need this only for a build from before 1.12. Without the copy, such a build also refuses `server/last-apply.json`. It then shows no last apply and counts them from 1 again.

Warning: the Pi then does not have the work done since the copy. That work is only in the folder `1.12` that the last line of the block names.

For each Pi, paste its line 2. Write the folder that `COPIED:` showed for this Pi after `copy=`, and paste the block:

```sh
copy="$HOME/pi-data-default-<date>-<time>"
(
    set -eu
    [ -d "$copy/server" ]
    roam stop "${pi[@]}"
    data=$(roam paths "${pi[@]}" | sed -n 's/^data  *//p')
    [ -d "$data" ]
    real=$(cd -P "$data" && pwd -P)
    aside=$real.$(date +%Y%m%d-%H%M%S)
    mkdir -m 700 "$aside" "$aside/new"
    cp -a "$copy/." "$aside/new"
    mv "$real" "$aside/1.12"
    mv "$aside/new" "$real"
    echo "BACK: $real, the data of 1.12: $aside/1.12"
)
```

Warning: start no build before each Pi has its last line `BACK:`. After an error, the data of 1.12 is still in its place, or in `1.12` in the new folder beside it.

## Start the older build

For `pi-roam`, by hand or as a service:

1. Switch to the build before. On macOS, use the folder `~/Library/Application Support/Pi/Install`, and write `-h` in place of `-T`.

	```sh
	cd "${XDG_DATA_HOME:-$HOME/.local/share}/pi/install" &&
	    ln -s "$(readlink previous)" current.new && mv -T current.new current
	```

2. Start Pi Roam as your row says.
3. On a Mac with Pi Roam Core, [check each `pi-roam` command](mac-core.md#update-each-pi-roam-command-first) again.

For an app on a Mac:

1. Move the new app out of its folder.
2. Give the old app, `<name>.app.<time>`, its name again.
3. Start it as your row says. The app remembers that you switched the Pis off.
