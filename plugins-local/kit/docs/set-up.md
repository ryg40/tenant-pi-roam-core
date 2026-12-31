# Set up the kit

This page shows how you connect the plugin with tenant-pi on the computer of the Pi.

Warning: do these steps in this order. While the plugin is on and cannot read the command rules, no agent of this Pi can run a shell command.

If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command.

1. Get tenant-pi, for example a clone of [tenant-pi-core](https://github.com/ryg40/tenant-pi-core). The version that was tested is its tag `core/20261222-607a65f`.
2. Run `pi-roam paths`. The line `config` names the configuration folder.
3. Write the file `tenant.kit.json` into that folder, with the whole path of your clone:

	```json
	{ "source": "/path/to/tenant-pi" }
	```

4. Install the plugin with [the command that the install of Pi Roam prints](../../../docs/plugins.md#installed-with-a-command).
5. The next page sends the key of [the memory](reference.md#the-memory) to its server at once, without encryption if the address starts with `http://`. As an owner, open **Owner's kit** in Settings. Under **Sources**, **Command rules** must say **Ready**. If a source says **Not available**, the line has the reason. Press **Check again** after a repair.

`skills` in the same file names other folders with skills. [The skills](reference.md#the-skills) has the rule.
