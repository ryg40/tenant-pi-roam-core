# Use in a company

This page is about the core edition. It says what the programs contact, what they keep on disk, and what this release does not have. Read it with [SECURITY.md](../SECURITY.md).

## What the programs contact

No program of this release sends telemetry, usage statistics or crash reports. The setting `enableAnalytics` of upstream is off, and no code sends anything for it.

| Program | Address | When | Switch |
| --- | --- | --- | --- |
| Terminal Pi | `pi.dev` | At the start: the model lists, when a provider has a key | `PI_OFFLINE=1` |
| Terminal Pi | `github.com` | First start without `fd` or `rg` on `PATH`. It takes the newest release and checks no checksum | Install both, or `PI_OFFLINE=1` |
| Terminal Pi | `registry.npmjs.org` and Git servers | The update check of your Pi packages, when you installed one | `PI_OFFLINE=1` |
| Pi Roam | `pi.dev` | The model list of each built-in provider that you added: every 4 hours, and when you press **Refresh models** | Start it with `PI_ROAM_MODEL_CATALOG=off pi-roam`, and restart it in the same way. The models of the build stay. The Mac app Pi Roam Core sets this by itself |
| Both | `openrouter.ai`, or the address that you set for this provider | The model list of your key, when you added OpenRouter: at first, then every 4 hours | Terminal Pi: `PI_OFFLINE=1`. Pi Roam: remove the provider |
| Pi Roam | The push service of your browser: of Google, Mozilla, Apple or Microsoft | A notice of the plugin `owner-tasks`, only after a person switched notices on in a browser. The text is encrypted | Leave the switches off, or the plugin out |
| Pi Roam | The address of your Jira, or `api.atlassian.com` when you set `cloudId` | The plugin `jira-board`, only when it is on and you wrote its configuration file with a real Jira: while an owner has its page open or uses `issues-to-jira`, and while the chat or a prompt that an owner started is at work | Leave the plugin off. If a Jira is connected, first [disconnect it](../plugins-local/jira-board/docs/set-up.md#disconnect-your-jira) |
| Pi Roam | `api.github.com`, or the address of your GitHub, Forgejo or Gitea in `tenant.issues-to-jira.json` | The plugin `issues-to-jira`, only when it is on, and while an owner uses it or opens a ticket in `jira-board` | Leave the plugin off. If the server has the token of a tracker, first take it away and restart the server |
| Pi Roam | The address of your OpenViking server | The plugin `memory`, while an owner uses its page, and the memory search of the plugin `kit` in a session | Leave the plugins out |
| Pi Roam, hc | Other computers over SSH: a host that you add in Pi Roam, a machine of hc, and the computer that `remote` in the configuration of servr names | While Pi Roam or hc uses that computer. hc connects again by itself after a loss | Remove the host, the machine or `remote` |
| Your browser | Any computer that the page names | The plugins `artifacts` and `docsite`: an HTML page that you open there runs its scripts at once. A script can send the text of the page and your network address to another computer, and you see nothing of it. The policy of the page stops its loads and requests, but not each contact: [Artifactr](../plugins-local/artifacts/docs/protection.md), [Docsite-Internal](../plugins-local/docsite/docs/protection.md) | Open only pages that you trust, or leave the plugins out |
| Both | Your model provider | Each request to a model. The chat of `jira-board` and its prompts **Rewrite**, **First prompt**, and **Architecture** send texts of tickets, without the keys, passwords and email addresses that a pattern finds. **Start session** there gives an ordinary agent the ticket without this filter. **First prompt** and **Architecture** also send passages of the repository that a person chose for the Jira project: [What goes to the provider of the model](../plugins-local/jira-board/README.md#what-goes-to-the-provider-of-the-model). **Let an agent write** in `issues-to-jira` sends an issue and the text for its type, also without a filter. **Find prompts** in `useful-prompts` sends [your request, the list of the prompts with your stars, and the texts of up to six prompts](../plugins-local/useful-prompts/docs/prompt-builder.md#what-your-provider-gets) | Your choice of provider |
| Both | Your MCP servers | When a server is configured | Remove the server |

- Terminal Pi does not ask for a newer upstream version. `PI_SKIP_VERSION_CHECK=0` switches this check on.
- `pi update` refuses to update Pi itself, because it would install upstream Pi.
- Pi Roam with no provider and no MCP server contacted nothing in a test of five minutes.
- No single switch covers both programs. `PI_OFFLINE` is for terminal Pi only.
- `/share` in terminal Pi uploads a session to a GitHub gist. It runs only when a person types it, and it needs the GitHub CLI with a login.

### Radius

Pi and Pi Roam do not contact Radius by themselves. Tests with an old key, an old sign-in, a Radius gateway, a Radius MCP server and a stored provider at Radius showed no request.

- The commands `pi-env install`, `pi-env enroll` and `pi-env agent` contact Radius. The installed `pi-env` refuses them. `pi-env status` and `pi-env uninstall` work, because an old enrollment needs them. `pi-env uninstall` contacts Radius one time, to remove an old enrollment.
- Pi and Pi Roam leave out a provider in `models.json` with an address at `radius.pi.dev`. Pi Roam also refuses this address in its form.
- They refuse an endpoint there in a stored sign-in, and the endpoints of Azure and Amazon Bedrock from the environment. One more check stops the requests that Pi and Pi Roam send to this name with `fetch`.
- The checks do not see a proxy at this name, a request with its own dispatcher, a script thread of code mode, or another program: [the whole list](branches.md#what-the-radius-checks-do-not-see).
- An address there that was stored before the update gets no key and no request. Pi Roam says so on the page of the provider, and you can change the address there.
- A computer that an older version added to Radius stays connected after the update, because its agent is a service of its own. `pi-env uninstall` ends this. It contacts Radius one time, to take the computer off the list there: [the steps](branches.md#upgrade-a-computer-that-used-radius).

These rules prevent a mistake. An agent with a shell can still contact each address, or start the `pi-env` daemon beside its launcher. [The program pi-env](branches.md#the-program-pi-env) describes the launcher. Block `radius.pi.dev` in your network when a contact must be impossible.

### Addresses that the build contacts

A build and the first install from it need these addresses. A company network must allow them on the computer that builds.

| Address | For what |
| --- | --- |
| `github.com`, with `github.com/earendil-works/pi` | The source of this fork and of upstream Pi |
| `registry.npmjs.org` | The npm packages |
| `nodejs.org` | Node |
| `deb.debian.org`, or `snapshot.debian.org` when the first one does not have the file any more | One library |
| `dl.earendil.com` | The `pi-env` programs |
| `pi.dev` | The installer script of upstream |
| `models.dev`, `openrouter.ai`, `ai-gateway.vercel.sh`, `integrate.api.nvidia.com` | The model lists |
| `static.rust-lang.org`, `ziglang.org`, `index.crates.io`, `static.crates.io`, `deps.files.ghostty.org`, `codeberg.org` | hc, only on Linux x64 and on a Mac with Apple silicon |

[Supply chain](#supply-chain) says how the build checks what it takes, and how you install on a computer without a network.

## Data and secrets on disk

| What | Where on Linux | Protection |
| --- | --- | --- |
| Keys and sign-ins of terminal Pi | `~/.pi/agent/auth.json` | Mode 0600, not encrypted |
| Sessions of terminal Pi | `~/.pi/agent/sessions/` | Not encrypted. Pi sets no mode: your `umask` decides, and with the usual one other users can read the files (0644) |
| Data of Pi Roam | `~/.local/share/pi/pis/<name>/` | Folder mode 0700 |
| Secrets of Pi Roam | In the same store | AES-256-GCM |
| Key of these secrets | Beside the data folder, `.<name>.secrets-key-<hash>/key` | Folder 0700, file 0600 |
| Settings of Pi Roam | `~/.config/pi/server/<name>/` | Your own file modes |
| Log of Pi Roam | `~/.local/state/pi/pis/<name>/logs/server.log` | Mode 0600, no rotation |

- Set the home folder to mode 0700, because other users can often read the session files otherwise.
- `models.json` can name a variable (`"$NAME"`) or a command (`"!command"`) in place of a key.
- In a test, a key in `models.json` was in no log, page or data file of Pi Roam.
- A backup of Pi Roam holds the encrypted secrets and not their key.

## Defaults

- Pi Roam listens on `127.0.0.1` only. The option `--host 0.0.0.0`, or `"host": "0.0.0.0"` in `pi.json`, opens it on every IPv4 interface, for a reverse proxy on another computer. There is no other choice.
- A reverse proxy must add TLS and its host name. The way from the proxy to Pi Roam is not encrypted, also not for sign-in tokens. With `0.0.0.0`, use a private network or a tunnel there, and let only the proxy reach the port.
- It refuses a request with an unknown host name, and a request from the page of another site.
- Data needs a sign-in. The page itself, its scripts and the sign-in pages load without one.
- A sign-in link works once and ends after ten minutes. Pi Roam sets no cookie: the browser keeps a token in its local storage.
- Each page has a content security policy, and no other site can show it in a frame.
- There is no guest and no invite link until a person with the right makes one.
- Port forwards and backup are off.
- Pi Roam does not limit wrong sign-in attempts. Set a limit in the reverse proxy.

## Rights of the agent

An agent runs commands with the rights of the user who starts it. There is no sandbox, and no approval before each command. Use an own user, a container or a virtual machine: [containerization.md](../packages/coding-agent/docs/containerization.md).

- `pi --tools <list>` and `pi --no-tools` limit the tools of terminal Pi.
- In a new Pi Roam, the tools that install or switch plugins and restart the server are off.

## Company network

- **Proxy, terminal Pi:** set `HTTPS_PROXY`, or `httpProxy` in the settings of the agent folder.
- **Proxy, Pi Roam:** set `HTTPS_PROXY` and also `NODE_USE_ENV_PROXY=1`. Without the second one, the server ignores the proxy.
- **Fixed settings:** Pi Roam reads the device policy `/etc/pi/pi.json` first. It can deny plugins, limit plugin sources, and lock values. The file must belong to root.
- **Fixed providers:** `/etc/pi/models.json` wins over an entry of the same name of the user. The policy can also restrict who makes a provider.
- Terminal Pi has no such file for an administrator.

## Supply chain

- `npm ci --ignore-scripts` installs the dependencies from the lock file. Each package there has a checksum.
- The build checks Node, esbuild and the libraries that it adds against checksums in this repository. It takes one library from `deb.debian.org`, or from `snapshot.debian.org` when the first one does not have it any more.
- The build takes the `pi-env` programs from `dl.earendil.com`, and the install takes the installer script of upstream from `pi.dev`. [scripts/upstream-build](../scripts/upstream-build) holds the SHA-256 of each one, and other content is refused. Each build takes the `pi-env` programs new, so a changed copy in the checkout does not go in.
- On Linux x64 and on a Mac with Apple silicon the build compiles hc from `programs/hc/`. It takes Rust from `static.rust-lang.org` and Zig from `ziglang.org`, each by the SHA-256 in [scripts/hc-tools](../scripts/hc-tools), and Ghostty from `github.com` by its commit. Cargo and Zig load their packages from `index.crates.io`, `static.crates.io`, `github.com`, `deps.files.ghostty.org` and `codeberg.org`, and check each one by a hash in the source.
- When upstream changes or removes one of these files, the build or the first install of this version stops. Then take a newer release of this fork.
- The build also reads the model lists of `models.dev`, `openrouter.ai`, `ai-gateway.vercel.sh` and `integrate.api.nvidia.com`. So two builds of one tag can differ.
- The addresses of the build have no setting for a mirror, except `PI_INSTALLER_DL_BASE` for `dl.earendil.com`.
- Without a mirror, build on one computer with a network, and install from there over SSH: `sh scripts/fork-install.sh <host>`. The other computer needs no network for this. The channel folder keeps the installer script, so a second install needs no network at all.
- The actions of the workflows are pinned to commits.
- Each release on GitHub has `sbom.cdx.json`, a list of the npm packages in the format CycloneDX, with the license where available. The Rust packages of hc are not in it: `programs/hc/Cargo.lock` lists them, and `hc --licenses` prints their licenses. `npm sbom --package-lock-only --sbom-format cyclonedx` writes it.

## Operation

- An install writes only into the home folder of the user.
- On Linux x64 and on a Mac with Apple silicon, an install on this computer (`local`) puts hc into `~/.local/bin` when the account has none. An install over SSH only prints the command for that. Neither changes an hc that is there, and nothing here updates or removes one by itself: [The program hc](branches.md#the-program-hc).
- `pi-roam status` shows the version. The build number is the name of the folder that `~/.local/share/pi/install/current` points to.
- An install restarts nothing. [Install the new version](update.md#install-the-new-version) has the restart for each way to start Pi Roam: by hand, with a Jira token, or as a service such as systemd.
- There is no command for a rollback. Build and install the older tag.
- The commands in [Remove Pi Roam](remove.md) take away the programs, then the build and the plugin files. They keep your data and settings. Before the removal, `pi-roam paths` names the folders of these.

## What this release does not have

- Single sign-on (SAML, OpenID Connect, LDAP).
- An audit log of sign-ins and actions.
- A sandbox or an approval for each command.
- A limit of sign-in attempts, and a rotation of the log.
- A central administration of many computers.
- A support contract, a response time or a certification.

Pi Roam has roles for the people in one Pi: Viewer, Participant, Editor and Admin.
