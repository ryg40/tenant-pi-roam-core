# Take a computer off Radius

This page shows how you end the connection of a computer that you added to Radius with an older Pi Roam.

Warning: such a computer stays connected after the update. Its agent, `pi-env agent`, is a service of its own. It gives the sessions and port forwards of the computer to Radius, and this fork has no switch for it.

## Before the update

Open the page **Global → Radius connection** in the old Pi Roam, and do two things there:

1. Switch off **Add this device to Radius**. This removes the agent and takes the computer off the list at Radius.
2. Choose **Sign out of Radius**. After the update, no page can delete the stored sign-in.

## After the update

If you did not do the first step, run these commands in a shell on that computer, with the path of the program there. The install prints them with their full paths when it finds the old enrollment. The program is not on `PATH`. It is at `~/.local/share/pi/env/bin/pi-env`, on macOS at `~/Library/Application Support/Pi/env/bin/pi-env`, and for an old enrollment at `~/.pi/env/bin/pi-env`.

1. See whether the computer is enrolled and whether the service runs:

	```sh
	~/.local/share/pi/env/bin/pi-env status
	```

2. If it is enrolled, take it off the list, and remove the service and its files. The command contacts Radius one time.

	```sh
	~/.local/share/pi/env/bin/pi-env uninstall
	```

	It prints `"uninstalled":true`. The program was in the folder that is gone now, so you cannot run `status` again.
3. If Radius does not answer, add `--force` to `uninstall`. The computer then stays in the list at Radius.
