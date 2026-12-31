# Set up the memory

This page shows how the plugin finds the OpenViking server and its key, and how you name another key. You need an OpenViking server that runs.

Warning: **Memory** sends the key to the server as soon as you open it. With an `http` address, the key crosses the network without encryption. Take `https` if the server is on another computer.

1. Look [where the connection comes from](#where-the-connection-comes-from). If none is there, or it is the wrong one, [name another connection](#name-another-connection).
2. [Install the plugin](../../../docs/plugins.md#installed-with-a-command).
3. Open **Memory**. The line above the list names the server and the user.

## Where the connection comes from

The plugin reads the connection again for each request, so a changed file counts without a restart. It takes the first of these that is there:

1. The file that `connection` in `tenant.memory.json` names. Then nothing else counts.
2. Variables of the Pi server, each one for itself: `OPENVIKING_URL` or `OPENVIKING_BASE_URL`, `OPENVIKING_BEARER_TOKEN` or `OPENVIKING_API_KEY`, `OPENVIKING_ACCOUNT`, and `OPENVIKING_USER`.
3. For what no variable names, the file that `OPENVIKING_CLI_CONFIG_FILE` names, else `~/.openviking/ovcli.conf`.

A file that is there but is no valid JSON stops the connection, also when the variables have all values.

The OpenViking plugins of your agents know more sources than this one, such as `ov.conf`, `OPENVIKING_CREDENTIAL_SOURCE`, and their own `plugin` sections. So the page can use another key than your agents.

## Name another connection

If you start Pi Roam with `--pi` or `--dir`, add that option to `pi-roam paths`.

1. Make a new, empty file, and run `chmod 600` on it, so that only your user can read it. Then write the address and the key into it.

	```json
	{ "url": "https://openviking.example.com", "api_key": "KEY" }
	```

	If the server needs them, add `account` and `user`. The plugin never uses `root_api_key`.

2. Run `pi-roam paths`. The line `config` names the configuration folder.
3. Write `tenant.memory.json` into that folder, with the whole path of the first file:

	```json
	{ "connection": "/path/to/ovcli.conf" }
	```

4. If **Memory** is open already, press **Read again**.

## Who can read the key

- A page never gets the key, and neither does the log. The plugin sends it only to the server of the connection.
- Your agents can have it. The sessions of Pi Roam get the variables of point 2, because the OpenViking tools of the agents need them.
- An agent that runs as your user can also read the file that `connection` names.

## When you miss memories

A key shows only the memories of its own user. Compare the user in the line above the list with the user of your agents. If they differ, [name the connection of your agents](#name-another-connection). A variable in your shell does not help when a service starts Pi Roam, because the service has variables of its own.
