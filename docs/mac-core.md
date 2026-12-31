# Pi Roam Core beside the full edition on a Mac

`Pi Roam Core.app` has Pis of its own, and it can run at the same time as the other apps of Pi Roam. This page shows what you update first, and how you stop or remove the app. [Give Pi Roam a window](desktop-window.md#on-a-mac) has the install and the update, and [Go back to the build before](go-back.md) the way back. [Folders of the Mac apps](install-reference.md#folders-of-the-mac-apps) says where its data is.

The app shows, starts, and stops only its own Pis. The other apps and your usual `pi-roam` do not list them. An update or a removal of one app leaves the others as they are. The apps are separate only by their folders. An agent of one app can still change each file of your account.

## Update each pi-roam command first

Warning: an older `pi-roam` does not know Pi Roam Core. When an agent or a terminal of the core runs it, `pi-roam stop` stops the Pi of the full edition. Do these steps before you use the core, and again after you go back to an older command.

1. List the commands in your own terminal. If it finds none, you are done.

	```sh
	type -a pi-roam
	```

2. Ask each one, by its path, for its folders. This changes nothing:

	```sh
	PI_ROAM_FAMILY=core "$HOME/.local/bin/pi-roam" paths
	```

	The command is new enough when the line `data` has the folder `Pi Roam Core`. If it has `Application Support/Pi/`, or if you see an error, the command is too old.
3. Update a command that is too old with [Build and install one edition](install.md#build-and-install-one-edition), and come back. Keep the edition that it has now.
4. Do step 2 again.

All that starts inside the core inherits `PI_ROAM_FAMILY=core`. With it, a new `pi-roam` of the core edition acts on the Pis of the core. One of the full edition refuses to start, restart, or stop a Pi.

## The command of the core

Outside the core, a plain `pi-roam` means the usual Pis. This holds in your own terminal, over SSH, and in a terminal of hc, also one that a page of the core opened. It also holds for a program that starts with a cleaned environment, for example with `env -i`, with `sudo`, or as a job of `launchd`. Use the full path there:

```sh
"$HOME/Library/Application Support/Pi Roam Core/bin/pi-roam" list
```

Each start of a Pi of the core writes this command again.

## If port 8861 is taken

If a Pi of the full edition uses port 8861, the core cannot start. Write `{ "port": 8862 }` into `~/.config/pi-roam-core/server/default/pi.json`. Then stop and start the Pi in the app.

## Get newer model lists

The core app takes the model lists of its build and asks `pi.dev` for none. To get newer ones, export `PI_ROAM_MODEL_CATALOG=https://pi.dev` in the start file of your shell. Then stop and start the Pi in the app.

## Stop the app and its Pis

Do this before you copy, put back, or delete data. The steps are for Pi Roam Core. They also hold for `Pi Roam Dev.app`, with the lines of that app.

1. In **System Settings → General → Login Items**, remove the app if it is there.
2. End the programs that run in terminals of the app. They go on after a stop.
3. Wait until the app shows no Pi as **Starting**. **Stop** leaves out such a Pi, and it can run later.
4. Switch each Pi off in the app. Then quit the app. If it asks, answer **Stop**.
5. In bash or zsh, paste line 1 of your app from [the table](go-back.md#choose-how-you-start-pi-roam), and then this block:

	```sh
	pis=$(roam list --json) || pis=failed
	case ${pis//\"state\":\"stopped\"/} in
	    *'"state":'*) echo "STOP: a Pi may still run" ;;
	    '{"v":1,"pis":['*']}') echo "SAFE: no Pi runs" ;;
	    *) echo "STOP: the command gave no complete list" ;;
	esac
	```

Go on only when it prints `SAFE`. The check does not see a Pi that you started with `--dir`.

If the command of the core is missing or fails, start a Pi of the core, because only this start writes the command:

1. Open the core app. If its Pi is off, switch it on. If it runs, stop it and switch it on again.
2. Wait until the Pi runs, and do all steps of this section again.

## Remove the app

1. [Stop the app and its Pis](#stop-the-app-and-its-pis). Use line 1 of Pi Roam Core, not of another app.
2. Move `Pi Roam Core.app` to the Trash. If you want to keep the data, go on with step 5.
3. Paste the block of the check again in the same terminal. Go on only when it prints `SAFE`.

	Warning: the next step deletes the sessions and sign-ins of the core app.

4. Delete the data. No other app uses these folders:

	```sh
	rm -rf "$HOME/Library/Application Support/Pi Roam Core" "$HOME/Library/Logs/Pi Roam Core" \
	    "$HOME/Library/Caches/Pi Roam Core" "$HOME/.config/pi-roam-core" \
	    "$HOME/Library/WebKit/com.earendil.pi-roam.core" "$HOME/Library/Caches/com.earendil.pi-roam.core" \
	    "$HOME/Library/HTTPStorages/com.earendil.pi-roam.core" \
	    "$HOME/Library/Saved Application State/com.earendil.pi-roam.core.savedState"
	defaults delete com.earendil.pi-roam.core
	```

5. Remove the command `pi`, but only when it is the link to this app:

	```sh
	[ "$(readlink ~/.local/bin/pi)" = "$HOME/Library/Application Support/Pi Roam Core/bin/pi" ] && rm ~/.local/bin/pi
	```

If you chose the Keychain as the vault, its item stays there. Do not delete items by their service name, because those of the full edition have the same one.
