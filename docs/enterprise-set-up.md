# Set up Pi Roam in a company

Build the core edition on one computer, install it on others, and limit it with rules of your company. First read [what an agent can do](enterprise.md#what-an-agent-can-do).

If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command on this page.

## Before you begin

You need a checkout of a core release. Each other checkout builds the full edition with the commands of this page, and its `README.md` does not have the sections to which this page links. From such a checkout, first clone the release with the `git clone` command in `README.core.md`. Then go on in that clone.

- Choose a computer that builds. It needs [these programs](../README.md#what-you-need). To install over SSH, it also needs `ssh` and `perl`, and both computers need `rsync`. Your network must allow [the addresses of the build](enterprise-reference.md#what-the-build-contacts).
- Make a user of its own for Pi on each computer that gets the install. A container or a virtual machine separates more.
- Make the home folder of that user private with `chmod 700 ~`. Otherwise other users can often read the sessions of Pi.

## Set the rules of your company

Do this before the first start. The files of the administrator are in `/etc/pi` on Linux, and in `/Library/Application Support/Pi` on macOS. The folder and the files must belong to root, and nobody else may write them. See [each file that Pi Roam reads](enterprise-reference.md#files-that-change-what-the-programs-do).

1. Write `/etc/pi/pi.json`. It can deny plugins, limit the sources of plugins, restrict who makes a provider, and lock values. This example denies the plugin for SSH hosts and locks the tool `bash` off:

	```json
	{
		"plugins": { "deny": ["pi.ssh"] },
		"kinds": {
			"pi.tools.coding": { "value": { "disabled": ["bash"] }, "lock": true }
		}
	}
	```

	Pi Roam does not start when this file has a key that it does not know. The example is no sandbox: an agent can still start commands with other tools, such as those for terminals.
2. Decide whether you give the providers, in `/etc/pi/models.json`.

	Warning: other users of the computer can often read this file. Put `apiKey` and secret `headers` on the provider, not on a model, and write each value as a variable (`"$NAME"`) or a command (`"!command"`). Pi Roam refuses a plain `apiKey` there, but not a plain secret in `headers`.

	If you do, write each provider into the file, with its `baseUrl`, so that [no model list chooses the address](enterprise-reference.md#pi-and-pi-roam). An entry there wins over an entry of the user with the same name.
3. Decide on the MCP servers that users can add with a file. Sessions start those in `~/.config/pi/mcp.json`. To prevent this, add an entry to `kinds` in `/etc/pi/pi.json`:

	```json
	"pi.mcp.files": { "value": { "machineFile": false, "projectFile": false }, "lock": true }
	```

Pi in the terminal reads no file of the administrator.

## Build and install

1. On the computer that builds, get the source and build it as in [Install](../README.md#install), up to `sh scripts/fork-build.sh`.
2. Install from there over SSH. The other computer needs no other network for this.

	Warning: the copy deletes your own files in `~/.cache/tenant-pi-roam/channel-core/pi-roam/stable/files/` on the other computer. Move them away first.

	```sh
	sh scripts/fork-install.sh <host>
	```

	The first install loads one script from `pi.dev` to the computer that builds. Later installs of this version need no network.
3. If the install prints a command for hc, run it on the other computer.

An install writes only into the home folder of the user, and it restarts nothing. For a newer version, follow [Update Pi Roam](update.md).

## Use the proxy of your company

- **Pi in the terminal:** set `HTTPS_PROXY`, or `httpProxy` in the settings of Pi.
- **Pi Roam:** set `HTTPS_PROXY` and `NODE_USE_ENV_PROXY=1` for the server. Without the second variable, the server ignores the proxy. If the proxy has a certificate of your company, also set `NODE_EXTRA_CA_CERTS` to the file with it.

## Stop the contacts that you do not want

Set these variables for each start and each restart:

- `PI_OFFLINE=1` for Pi in the terminal. Install `fd` and `rg` yourself, because Pi then downloads neither.
- `PI_ROAM_MODEL_CATALOG=off` for Pi Roam. It then downloads no model list from `pi.dev` or from the address that you set in its place. A newer list that it saved before can still set the address of a model. If you added OpenRouter, Pi Roam still asks OpenRouter for the model list of your key. The Mac app Pi Roam Core sets this variable by itself.

The reference has [the switch for each other address](enterprise-reference.md#what-the-programs-contact). An agent with a shell can contact any address that your network allows. When a contact must be impossible, block it in the network.

## Open Pi Roam to other computers

Pi Roam listens on `127.0.0.1` and uses no encryption. For other computers, put a reverse proxy with TLS in front of it.

Warning: the way from the proxy to Pi Roam is not encrypted, not even for sign-in tokens. If the proxy is on another computer, use a private network or a tunnel between the two. Let only the proxy reach the port.

1. Set up the proxy. It must keep the header `Host` and pass WebSocket connections on. Also set a limit for sign-in attempts there, because Pi Roam has none.
2. Start Pi Roam with the host name of the proxy. It refuses a request with a name that it does not know:

	```sh
	pi-roam --public-host pi.example.com
	```

	If the proxy is on another computer, also add `--host 0.0.0.0`. Pi Roam then listens on every IPv4 interface. To keep this choice, write `"host": "0.0.0.0"` into the `pi.json` of the Pi.
3. Open the sign-in link with `https` that the command prints. It works once, for ten minutes.
4. To keep the host name after a stop, add it under **Public address** in Pi Roam.
