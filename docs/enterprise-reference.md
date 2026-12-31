# Reference for a company

[Use in a company](enterprise.md) helps you decide, and [Set up Pi Roam in a company](enterprise-set-up.md) has the steps.

## What the programs contact

Pi here means Pi in the terminal.

### Pi

`PI_OFFLINE=1` stops the first three contacts of this table, except `pi update --models`.

| Address | When |
| --- | --- |
| `pi.dev` | For the model list of each provider that has a key: at the start, when you open the list of models, and after a sign-in. After a successful check, Pi waits four hours, except for OpenRouter. `pi update --models` always asks |
| `github.com` | When `fd` or `rg` is not on `PATH`. Pi then loads the newest release and checks no checksum |
| `registry.npmjs.org` and Git servers | At the start, for updates of your Pi packages, and to install missing ones. This includes the packages that a project names, once you trust the project |
| `huggingface.co` | When you search for a model with `/llama`. Pi sends your [Hugging Face token](#data-and-secrets-on-disk) when it finds one |
| A GitHub gist | When you type `/share`. This uploads the session with the GitHub CLI |

Pi does not ask for a newer version of upstream, unless you set `PI_SKIP_VERSION_CHECK=0`. `pi update` does not update Pi itself.

### Pi Roam

| Address | When | How you stop it |
| --- | --- | --- |
| `pi.dev`, or the server in `PI_ROAM_MODEL_CATALOG` | Every four hours for the model list of each built-in provider that you added, and when you press **Refresh models**. After a failure, it asks again in 15 minutes if it has no saved list | Start and restart Pi Roam with `PI_ROAM_MODEL_CATALOG=off` |
| The npm registry or the Git server of a plugin | When you install or update a plugin from there. For its update check, at each start of the server, then once a day, and when a person or an agent asks for it. A plugin with a fixed version is not checked | Remove the source of the plugin. A plugin that is only off is still checked. To stop only the checks at the start and each day, write `"plugins": { "updateChecks": false }` into the `pi.json` of the Pi |
| Computers over SSH | While Pi Roam uses a host that you added, or while `servr` or `artifacts` reads from the computer that `remote` in the configuration of servr names | Remove the host or `remote` |
| Any `https` address, from your browser | While you look at an HTML widget, a page that an agent wrote. Its scripts run at once. They can load from each address, and send away what is in the widget | Write `"plugins": { "deny": ["pi.html-widgets"] }` into `/etc/pi/pi.json` |

An installed Pi Roam has no npm, so it refuses a plugin that needs the npm registry.

### Pi and Pi Roam

| Address | When | How you stop it |
| --- | --- | --- |
| Your model provider | At each request to a model, for a sign-in, and to renew it. By default also between requests: the programs can send the last request again, to keep the cache of the provider warm. They stop at the latest half an hour after the agent is done | Choose another provider. To stop only the repeated request, write `"cacheWarming": "off"` into `~/.pi/agent/settings.json`, and turn **Keep cache warm** off for the provider in Pi Roam |
| `openrouter.ai`, or the address that you set for this provider | For the model list of your key, when you added OpenRouter. Pi asks each time that it asks `pi.dev` for OpenRouter. Pi Roam asks at first, every four hours, after **Refresh models**, after a change of the list from `pi.dev`, and 15 minutes after a failure | For Pi, `PI_OFFLINE=1`, except `pi update --models`. In Pi Roam, remove the provider |
| Your MCP servers, and the sign-in servers that they name | While a server is configured, also in a [file `mcp.json`](#files-that-change-what-the-programs-do) | Remove the server |

A model list from `pi.dev` can name the address of a model. The programs then send the requests and your key to that address. They refuse only addresses at `radius.pi.dev`. To choose the address yourself, set `baseUrl` for the provider in `models.json`.

### Plugins

A plugin contacts nothing while it is off or not installed.

| Plugin | Contacts | When |
| --- | --- | --- |
| `jira-board` | Your Jira, or `api.atlassian.com` when you set `cloudId` | Only with a real Jira in its configuration: while an owner has its page open or uses `issues-to-jira`, and while the chat or a prompt works. To stop it, first [disconnect your Jira](../plugins-local/jira-board/docs/set-up.md#disconnect-your-jira) |
| `issues-to-jira` | `api.github.com`, or the trackers in `tenant.issues-to-jira.json` | While an owner uses it, or opens a ticket in `jira-board`. Before you switch it off, take the token of the tracker away from the server and restart the server |
| `memory`, `kit` | Your OpenViking server | While an owner uses the page of `memory`, and for the memory search of `kit` in a session |
| `owner-tasks` | The push service of your browser, from Google, Mozilla, Apple, or Microsoft | For a notice, after a person switched notices on in that browser. The text is encrypted |
| `artifacts`, `docsite` | Any computer that a page names, from your browser | When you open an HTML page. Its scripts run at once and can send away the text of the page and your network address. The policy of the page does not stop every way: [Artifactr](../plugins-local/artifacts/docs/protection.md), [Docsite-Internal](../plugins-local/docsite/docs/protection.md) |

Some plugins send texts to your model provider:

- `jira-board` sends texts of tickets. A filter takes out much of what looks like a key, a password, or an email address, but not for **Start session**. **First prompt** and **Architecture** also send passages of a repository: [What goes to the provider](../plugins-local/jira-board/docs/reference.md#what-goes-to-the-provider).
- `issues-to-jira` sends the issue and the text for its type when you press **Let an agent write**. No filter changes [what the model gets](../plugins-local/issues-to-jira/docs/reference.md#what-a-model-gets).
- `useful-prompts` sends [your request, the list of prompts, and up to six prompts](../plugins-local/useful-prompts/docs/prompt-builder.md#what-your-provider-gets) when you press **Find prompts**.

### hc

hc connects over SSH to each machine that you added to it, and connects again after a loss. To stop it, remove the machine. hc downloads nothing, unless you set `HERDR_RELEASES_URL`.

### Radius

Pi and Pi Roam do not use Radius, the hosted service of the makers of Pi. They refuse a provider, a sign-in, or an MCP server with an address at `radius.pi.dev`. The checks [do not see every way](radius.md#what-the-checks-do-not-see). Block `radius.pi.dev` in your network when a contact must be impossible.

- The install brings `pi-env`, a program of upstream. Its commands `install`, `enroll`, and `agent` would contact Radius, and [its launcher refuses them](radius.md#the-program-pi-env).
- A computer that an older version added to Radius stays connected after the update. Follow [Take a computer off Radius](leave-radius.md). `pi-env uninstall` contacts Radius one time to end the connection.

## Data and secrets on disk

The paths are those of Linux. For Pi, `--agent-dir` or `PI_CODING_AGENT_DIR` replaces `~/.pi/agent/`. If you start Pi Roam with `--pi` or `--dir`, give the same option to `pi-roam paths`. This command names the folders of Pi Roam.

| What | Where | Protection |
| --- | --- | --- |
| Keys and sign-ins of Pi | `~/.pi/agent/auth.json` | Not encrypted. Pi makes the file with mode 0600, and keeps the mode of a file that is there |
| Sign-ins of Pi to MCP servers | `~/.pi/agent/mcp-auth.json` | The same |
| Keys that you write into a file | `~/.pi/agent/models.json`, `~/.pi/agent/mcp.json`, and `models.json` in the settings of Pi Roam | Not encrypted. The modes that you set |
| Sessions of Pi | `~/.pi/agent/sessions/` | Not encrypted. Your `umask` sets the mode, so other users can often read the files |
| Data of Pi Roam | `~/.local/share/pi/pis/<name>/` | Folder mode 0700 |
| Secrets of Pi Roam: keys and sign-ins of providers, MCP servers, and SSH hosts | In the data of Pi Roam | AES-256-GCM |
| Key of these secrets | `~/.local/share/pi/pis/.<name>.secrets-key-<hash>/key` | Folder mode 0700, file mode 0600. A backup of Pi Roam does not hold it |
| Key that signs the notices of `owner-tasks` | In the data of Pi Roam | Not encrypted |
| Settings of Pi Roam | `~/.config/pi/server/<name>/` | The modes that you set |
| Screens of the terminals of hc | `~/.local/state/herdr-core/` | Folder mode 0700, not encrypted |
| Log of Pi Roam | `~/.local/state/pi/pis/<name>/logs/server.log` | Mode 0600, no rotation |

Each program with the rights of your user can read all of these files, so an agent can too. In `models.json`, a variable (`"$NAME"`) or a command (`"!command"`) can stand in place of a key.

The programs also read keys that others keep:

| What | Where |
| --- | --- |
| Keys of providers, for Pi | Variables such as `OPENAI_API_KEY`. For Amazon Bedrock and Google Vertex AI, also the sign-in of the tools `aws` and `gcloud` in your home folder. Bedrock also accepts the file in `AWS_WEB_IDENTITY_TOKEN_FILE` |
| Hugging Face token, for `/llama` in Pi | The first one of `HF_TOKEN`, the file in `HF_TOKEN_PATH`, `$HF_HOME/token`, `$XDG_CACHE_HOME/huggingface/token`, and `~/.cache/huggingface/token` |
| SSH keys | Your own setup of SSH |
| Tokens of `jira-board` and `issues-to-jira` | Variables of the server |
| Key of OpenViking, for `memory` and `kit` | Variables such as `OPENVIKING_API_KEY`, or `~/.openviking/ovcli.conf` |

## Files that change what the programs do

Pi Roam reads the files of the administrator before those of the user. For each file in `/etc/pi`, it also reads the files in the folder `<name>.d`, for example `/etc/pi/pi.d/`.

| Who writes it | File | Changes |
| --- | --- | --- |
| Administrator | `/etc/pi/pi.json` | What people may install, make, and change |
| Administrator | `/etc/pi/models.json`, `/etc/pi/mcp.json` | Providers and MCP servers of each Pi Roam on this computer. An MCP server can be a program that Pi Roam starts |
| Administrator | `/etc/pi/keybindings.json`, `/etc/pi/tenant.<plugin>.json` | Keys, and settings of a plugin |
| User | The same names in `~/.config/pi/server/<name>/` | The same for one Pi Roam. `pi.json` also has the port, the address, and the sources of plugins |
| User | `~/.config/pi/plugins/`, `~/.config/pi/server/<name>/plugins/` | Plugins. Their code runs in the server. To switch both folders off, write `"plugins": { "ownFolder": false }` into `/etc/pi/pi.json` |
| User | `~/.config/pi/mcp.json` on each computer where an agent works | MCP servers for the sessions there. On by default |
| Project | `.pi/mcp.json` | The same for one project. Off by default in Pi Roam |
| User or project | `AGENTS.md` in `~/.config/pi/`, in the project, and in each folder above it. The folders `skills` and `prompts` in `~/.config/pi/` and `.pi/`, and `.agents/skills` | What the agents of Pi Roam are told |
| User | `~/.pi/agent/` | Everything of Pi in the terminal: `settings.json`, `models.json`, `mcp.json`, `AGENTS.md`, and the folders `extensions`, `skills`, and `prompts` |
| Project | `.pi/`, `.agents/skills`, and `AGENTS.md` | Pi in the terminal, for one project. Pi loads settings, extensions, skills, prompts, and MCP servers only when you trust the project or a folder above it. It reads `AGENTS.md` without trust, and ignores `.pi/models.json` |

In each folder, `AGENTS.override.md` takes the place of `AGENTS.md`. See [all file names, in their order](../apps/roam/plugins/prompt/README.md#for-agents).

## What a Viewer and a Participant can change

These rights add to [the table of roles](enterprise.md#who-can-do-what-in-pi-roam).

| Thing | Viewer | Participant |
| --- | --- | --- |
| HTML widget | Change its shared data, and report errors that the agents can read | Write a new version, and run code in a widget that another person has open. If that person can send messages to the agent of the session, the code can do so in their name |
| Session | Upload attachments of up to 2 GiB each, but replace no file. Resolve or reopen comments of others on code changes | Write to the agents and the people, answer questions of the agents, and archive or restore subagents |
| Markdown document | None | Edit the text |
| Board of `canvas`, which is off at first | None | Draw, and change or erase the items of others |

## Defaults of Pi Roam

- The server listens on `127.0.0.1`. The only other choice is `0.0.0.0`, with `--host` or with `"host"` in `pi.json`.
- The server refuses a request with an unknown host name, and a request from the page of another site.
- Without a sign-in, a browser gets only the page itself, its scripts, and the sign-in pages.
- A sign-in link works once and ends after ten minutes. A sign-in ends after 400 days without use.
- Pi Roam sets no cookie. The browser keeps a token in its local storage.
- Each page has a content security policy, and no other site can show it in a frame.
- No guest and no invite link exists until somebody makes one.
- Port forwards and backup are off.
- For the agents, the tools that install or switch plugins and restart the server are off.

To limit the tools of Pi, start it with `pi --tools <list>` or `pi --no-tools`.

## What the build contacts

| Address | For what | Check |
| --- | --- | --- |
| `github.com` | This fork, upstream Pi, `patchelf`, and Ghostty | Git commits. A SHA-256 for `patchelf` |
| `registry.npmjs.org` | The npm packages | The checksums in the lock file |
| `nodejs.org` | Node | A SHA-256 in this repository |
| `deb.debian.org`, or `snapshot.debian.org` when the first one does not have the file | The library `libatomic` | A SHA-256 in this repository |
| `dl.earendil.com`, `pi.dev` | The `pi-env` programs, and the installer script | The SHA-256 in [scripts/upstream-build](../scripts/upstream-build) |
| `models.dev`, `openrouter.ai`, `ai-gateway.vercel.sh`, `integrate.api.nvidia.com` | The model lists | None, so two builds of one tag can differ |
| `static.rust-lang.org`, `ziglang.org` | Rust and Zig for hc | The SHA-256 in [scripts/hc-tools](../scripts/hc-tools) |
| `index.crates.io`, `static.crates.io`, `deps.files.ghostty.org`, `codeberg.org`, `github.com` | The packages of hc and Ghostty | A hash in their source |

- The build compiles hc only on Linux x64 and on a Mac with Apple silicon. Other systems do not need the last two rows.
- When upstream changes or removes a file that has a checksum, the build or the first install stops. Then take a newer release of this fork.
- For a mirror of `dl.earendil.com`, set `PI_INSTALLER_DL_BASE`. `npm ci` follows the `registry` setting of npm, but the build loads the programs of esbuild from the address in the lock file. The scripts of this fork have no mirror setting for the other addresses.
- The workflows on GitHub pin their actions to commits.
- Each release on GitHub has `sbom.cdx.json`, a list of the npm packages in the format CycloneDX. The Rust packages of hc are in `programs/hc/Cargo.lock`, and `hc --licenses` prints their licenses.
