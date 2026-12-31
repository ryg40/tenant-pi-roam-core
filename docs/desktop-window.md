# Give Pi Roam a window on the desktop

`scripts/desktop-install.sh` gives Pi Roam a window of its own, apart from the tabs of a browser. It works without `sudo`. Run the commands in the root of a checkout.

## On Linux

The script makes a menu entry that opens your server in a browser of the Chromium family:

```sh
sh scripts/desktop-install.sh linux https://pi.example.com
```

- The sign-in is that of your browser profile. The desktop finds the window by its name only for the profile `Default`.
- If you always start your browser with options, give the browser and the options after the address, for example `helium --remote-debugging-port=9222`. The window can be the first one of the browser, and the whole browser then runs with the options of the entry.
- For another computer, run `ssh <host> sh -s -- linux https://pi.example.com <scripts/desktop-install.sh`. It needs no checkout there.

To remove the entry, delete the two files that the script names.

## On a Mac

The script builds an app from the commit `HEAD` and puts it into `/Applications`. You need Apple silicon, Xcode, write access to that folder, and [what a build needs](install.md#before-you-begin).

Warning: when you close the last window or quit, the app asks whether it shall stop the Pis. **Stop** stops each Pi that the app shows as on, also one that it did not start.

Warning: after an update, a build from before 1.12 deletes the search index. Only a copy of the data from before the update prevents this loss.

1. Run `sh scripts/setup-remotes.sh`, one time in each clone.
2. Quit the old app of the same name. If its Pis ran last with a version from before 1.12, first [copy their data](go-back.md), and come back.
3. Build and install the app. Run only the line that you want:

	```sh
	sh scripts/desktop-install.sh mac                 # the edition of this checkout
	sh scripts/desktop-install.sh mac --edition core  # Pi Roam Core.app, the core edition
	```

	A checkout of a core release builds only `Pi Roam Core.app`. Each other checkout builds `Pi Roam Dev.app`, the full edition, unless you name the core. `--to <folder>` takes another folder, which must exist.
4. Before you use Pi Roam Core, [check each `pi-roam` command](mac-core.md#update-each-pi-roam-command-first) on this Mac.
5. Open the app. It uses the default Pi of this Mac, or starts it, unless you switched that Pi off in the app. Switch on each other Pi that you want.

The app does not update itself. For an update, do these steps again from a newer commit. The old app stays beside the new one as `<name>.app.<time>`, so that you can [go back](go-back.md). [The Mac apps](install-reference.md#folders-of-the-mac-apps) lists their folders, ports, and limits.

To remove `Pi Roam Dev.app`, quit it and move it to the Trash. The data stays, because `Pi Roam.app` and `pi-roam` use it. Pi Roam Core has [its own steps](mac-core.md#remove-the-app).
