# Set up Travelr and Walkr

This page shows how you connect the plugin with servr, on this computer or on another one. servr itself does not have to run.

## What the computer with the data needs

- `python3`.
- The files of servr. On the computer of the Pi, the plugin [finds them by itself](../../../docs/plugins.md#pages-that-wait-for-tenant-pi). On another computer, it needs the program `servr` in `PATH` or in `~/.local/bin` there.
- For Walkr: Walkr and its Node, as for its own commands.

If the data is on another computer, the user of the Pi also needs an `ssh` that connects there without a question.

## Steps

1. If the data is on another computer, open `tenant-servr/config.json` on the computer of the Pi. The file lies in the `XDG_CONFIG_HOME` of the Pi server if that is an absolute path, else in `~/.config`. Its key `remote` must name the other computer. The plugin then connects there by itself while an owner has Pi Roam open.
2. In the full edition, [install the plugin](../../../docs/check-a-plugin.md#install-it-on-your-pi). The core has it built in.
3. Open **Travelr**. If there is no such entry half a minute after the install of tenant-pi, or the page says that servr is not on the computer that holds its data, go on with [another folder of servr](#name-the-folder-of-servr).
4. Open **Walkr**. It shows your sessions.

## Name the folder of servr

If you start Pi Roam with `--pi` or `--dir`, add that option to `pi-roam paths`.

1. Run `pi-roam paths`. The line `config` names the configuration folder.
2. Write `tenant.servr.json` into that folder. The path is the folder `packages/servr` of tenant-pi, on the computer that holds the data:

	```json
	{ "servr": "/path/to/packages/servr" }
	```

3. Press **Try again** on the page.

## Get the button for the browser

The button **Open in the browser** needs the key `publicOrigin` in `tenant-servr/config.json` on the computer that holds the data. The key must be an `https` address. The file lies in the `XDG_CONFIG_HOME` of that computer if that is an absolute path, else in `~/.config`. For all repositories, one repository, or an initiative, servr also needs `travelr` in its key `appPages`.
