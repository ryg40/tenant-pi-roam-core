# Try the plugins in a test Pi

This page shows how you start a Pi of its own with the plugins of this folder, apart from the Pi that you use. The script `try.sh` needs the `realpath -m` of GNU. It was tried on Linux only.

Warning: the test Pi shows your real terminals, tasks, and files. What you type, start, close, or answer there is real.

## Start it

1. Put Node 26.15.1 or newer, with its `npm`, into `PATH`.
2. If a test Pi runs, stop it, because the next step writes over its program files.
3. Make a local release with [the commands for it](../../docs/check-a-plugin.md#make-a-local-release).
4. In the root of the repository, start the test Pi with these plugins. `worktrees` needs Git:

	```sh
	sh plugins-local/try.sh start todos worktrees bar
	```

5. Open the link that the command prints. It signs in one browser as an owner.

Add the plugins [whose programs you have](../README.md#the-plugins), for example `hc-agents hc-terminal`. To add plugins later, stop the test Pi and start it with their names. The plugins of an earlier start stay.

Warning: a start without names installs all plugins, also `kit`. Its agents can then run no shell command until [the configuration file of `kit`](../kit/docs/set-up.md) is in the configuration folder of the test Pi.

## Use it

The test Pi listens on `127.0.0.1:8840`. From another computer, first run `ssh -L 8840:127.0.0.1:8840 <this computer>`, and then open the link there.

| Command | What it does |
| --- | --- |
| `sh plugins-local/try.sh link` | Prints a new link, for one more browser |
| `sh plugins-local/try.sh pi paths` | Names the folders of the test Pi. The line `config` is the one for [configuration files](../README.md#configuration-files) |
| `sh plugins-local/try.sh pi config check` | Names the mistakes in the configuration files |
| `sh plugins-local/try.sh stop` | Stops the test Pi and keeps its folder |
| `sh plugins-local/try.sh pi plugin list` | Lists the plugins of the test Pi |

Stop the test Pi when you are done. With `owner-tasks`, it takes one of the four links that the program for the tasks has.

## Change its place

Set these variables before a command. Give the same values to each later command.

| Variable | Names | Without it |
| --- | --- | --- |
| `TRY_PORT` | The port | 8840 |
| `TRY_DIR` | The folder of the test Pi. Take none below `/tmp`: Pi Roam watches the folder around it, and a full one keeps a whole processor core busy | `~/.cache/tenant-pi-roam/try` |
| `TRY_RELEASE` | The folder of the local release | `~/.cache/tenant-pi-roam/plugin-dev/release` |
| `TRY_NODE` | A folder with another `node` | `~/.cache/tenant-pi-roam/plugin-dev/node26` if it is there, else the `node` in `PATH` |
