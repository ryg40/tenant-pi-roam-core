# Set up Configuratr

This page shows how you connect Configuratr with servr, the web app of [tenant-pi](https://github.com/ryg40/tenant-pi-core). You need `python3` and the files of servr on the computer of the Pi. servr does not have to run.

If you start Pi Roam with `--pi` or `--dir`, add that option to `pi-roam paths`.

1. In the full edition, [install the plugin](../../../docs/check-a-plugin.md#install-it-on-your-pi). The core has it built in.
2. Press **Configuratr** in the title bar. If the page shows your settings, you are done.
3. If there is no such entry half a minute after the install of tenant-pi, or the page says that servr is not on this computer, run `pi-roam paths`. The line `config` names the configuration folder.
4. Write `tenant.configuratr.json` into that folder, with the whole path of the folder `packages/servr` in tenant-pi:

	```json
	{ "servr": "/path/to/packages/servr" }
	```

Without the file, the plugin [looks for the program `servr` or `artifactr`, and then for the folder of tenant-pi](../../../docs/plugins.md#pages-that-wait-for-tenant-pi). servr's own configuration says which kit and which profile show (`configuratr.kit`, `configuratr.profile`). The home folder is that of the user who runs the Pi.
