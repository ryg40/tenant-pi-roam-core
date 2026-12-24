# Pi and Pi Roam, a fork

This is a fork of [Pi](https://github.com/earendil-works/pi), a coding agent for the terminal, with Pi Roam, its web interface. It is the **core edition**: Pi, Pi Roam and [plugins for Pi Roam](plugins-local/README.md). It is not made, reviewed or supported by the makers of Pi.

Warning: the install commands of `pi.dev`, also those in the documents of upstream in this tree, install upstream Pi and not this fork.

## What you need

- Linux or macOS, on x86-64 or arm64.
- Node 26.15.1 or newer with its `npm`, and `git`, `jq`, `curl`, `tar`, `unzip`, `ar` and `c++` on `PATH`.
- For the build, a network connection to `github.com`, `registry.npmjs.org`, `nodejs.org`, `deb.debian.org`, `dl.earendil.com` and `pi.dev`, and for the model lists to `models.dev`, `openrouter.ai`, `ai-gateway.vercel.sh` and `integrate.api.nvidia.com`. When `deb.debian.org` does not have a file any more, the build asks `snapshot.debian.org`.
- A browser: Chrome 102, Safari 26.2, Firefox 147, or newer.
- An account or an API key of a model provider.
- For Pi in the terminal: `fd` and `ripgrep` (`rg`) on `PATH`. Without them the first start downloads the newest ones from GitHub, without a checksum. `PI_OFFLINE=1` stops this download.

## Install

```sh
git clone --branch core-v0.2.3 https://github.com/ryg40/tenant-pi-roam-core.git
cd tenant-pi-roam-core
sh scripts/setup-remotes.sh
sh scripts/fork-build.sh
sh scripts/fork-install.sh local
```

Warning: put no files and no links of your own into the program folder, `~/.local/share/pi/install`, or `~/Library/Application Support/Pi/Install` on macOS. It belongs to the program. An update deletes old builds there with all that is in them, and keeps nothing of it.

When an upstream Pi Roam is on the computer, the last command stops. `sh scripts/fork-install.sh --replace-edition local` replaces it. More: [docs/branches.md](docs/branches.md#build-and-install).

## First start

1. Run `~/.local/bin/pi-roam`. It starts the server on `127.0.0.1`, port 8799, and prints a sign-in link. For another port, first write `{ "port": 8860 }` into `~/.config/pi/server/default/pi.json`.
2. Open the link in a browser on this computer. Each further `pi-roam` prints a new link.
3. Choose **Show me around**. Its first step adds a model provider: sign in there, or give an API key.
4. Install the plugins that you want, with the commands that the install printed. The table below says what each one needs.
5. Check the setup with `sh scripts/fork-doctor.sh`. It only reads. It also counts a missing program or plugin that you do not want as a `FAULT`: leave that one.

## Plugins

| Needs | Plugins |
| --- | --- |
| Nothing more (`worktrees`: Git) | `todos`, `worktrees`, `bar`, `torch-light` |
| hc, from [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core) | `hc-agents`, `hc-chat` (also `python3`), `hc-files`, `hc-machines`, `hc-start`, `hc-terminal`, `hc-window` |
| hc and tenant-pi | `hc-roles` |
| tenant-pi, from [tenant-pi-core](https://github.com/ryg40/tenant-pi-core) | `artifacts`, `configuratr`, `kit`, `quota`, `servr` |
| The full edition of tenant-pi for the tasks, hc for the notices | `owner-tasks` |
| An OpenViking server | `memory` |

The tested version of tenant-pi is its tag `core/20261222-607a65f`. The desktop window [tenant-herdr](https://github.com/ryg40/tenant-herdr) shows the same terminals, and no plugin needs it. More: [plugins-local/README.md](plugins-local/README.md).

Warning: without tenant-pi and its configuration file, `kit` refuses each command of each agent. Leave it out then.

## Update

Warning: move your own files out of the [program folder](#install) first. The update deletes old builds with all that is in them.

In the clone, with the tag of the newer release in place of `core-vX.Y.Z`:

```sh
git fetch origin tag core-vX.Y.Z
git switch --detach core-vX.Y.Z
sh scripts/fork-build.sh
sh scripts/fork-install.sh local
~/.local/bin/pi-roam restart
```

Then run the `plugin remove` and `plugin install` commands that the install printed. Until then the Pi keeps its old plugins.

`core-v0.2.3` is the next version after `core-v0.2.2`: a clone of 0.2.2 updates with the commands above. Each user should update: it has changes in how text is shown on a terminal.

A clone of `core-v0.2.1` or older has another history: rename its folder, make a new clone with the commands of [Install](#install), and go on with the restart above. Sessions, sign-ins and settings stay. Then delete the old clone.

## Remove

```sh
c="${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core"
sh "$c/install.sh" --uninstall && [ ! -e ~/.local/bin/pi-roam ] &&
  rm -r "$c" ~/.local/share/tenant-pi-roam
```

The second line stops Pi Roam and removes the program. Only when the program is gone, the third one removes the build and the plugin files. When you answer no, or when another Pi of this install still runs, both stay. Your sessions, sign-ins and settings stay. `pi-roam paths` names their folders: run it before the removal when you want to delete them too.

## Calls to servers of upstream

| Program | Calls | Switch it off |
| --- | --- | --- |
| Pi Roam | `pi.dev`, for the model list of each built-in provider that you added: every 4 hours and at **Refresh** | Start it with `PI_ROAM_MODEL_CATALOG=off pi-roam`, and restart it in the same way. Its log then names the value as an error, and the models of the build stay |
| Pi in the terminal | `pi.dev`, at the start: the model lists. The check for a newer upstream version is off in the core; `PI_SKIP_VERSION_CHECK=0` switches it on | `PI_OFFLINE=1`. It also stops the update check of your Pi packages and the download of `fd` and `ripgrep` from GitHub |
| The build and the first install from it | `github.com/earendil-works/pi`, `pi.dev` and `dl.earendil.com`. [scripts/upstream-build](scripts/upstream-build) has the SHA-256 of each program that they take from the last two | None. There is no mirror setting for all of them: build once, then install from there |

For a company network, a proxy, the data on disk and what this release does not have: [docs/enterprise.md](docs/enterprise.md). Pi Roam uses `HTTPS_PROXY` only together with `NODE_USE_ENV_PROXY=1`.

`pi update` in the terminal refuses to update Pi itself, because it would install upstream.

Pi and Pi Roam do not use Radius, the hosted service of upstream. Its program `pi-env` is in the install, but the commands `pi-env install`, `enroll` and `agent`, which contact `radius.pi.dev`, are off. [What this does not cover](docs/branches.md#the-program-pi-env).

## Known limits

- Pi has no permission system of its own. It runs with the rights of the user who starts it. For a stronger limit, run it in a container or a virtual machine: [containerization.md](packages/coding-agent/docs/containerization.md).
- The plugins that use hc were not tried on macOS.
- Pi Roam on Windows is not finished, and this fork has no install for it.
- There are no builds to download. When upstream changes or removes a file that the build takes, an old release cannot be built any more: take the newest one.

## What is different from upstream

- The plugins in `plugins-local/`.
- No use of Radius, the hosted service of the makers of Pi: [Radius](docs/branches.md#radius).
- No sign-in for the Google AI Ultra plan. A fork needs its own client for it: [Terms of upstream](docs/branches.md#terms-of-upstream).
- Some built-in plugins are off until you switch them on: [Off in the core](docs/branches.md#off-in-the-core).
- Its own workflows in `.github/workflows/`, and none of upstream: [CI of the core](docs/branches.md#ci-of-the-core).

[docs/branches.md](docs/branches.md#local-changes-to-upstream-files) lists each changed file of upstream.

## What is where

| Folder | Holds |
| --- | --- |
| `packages/` | Pi and its libraries. [The terminal agent](packages/coding-agent/README.md) has the guides for its use |
| `apps/roam/` | Pi Roam, with [its documents](apps/roam/docs/README.md) |
| `plugins-local/` | The plugins of this fork |
| `docs/` | How this fork is built, released and scanned, and its [use in a company](docs/enterprise.md) |
| `scripts/` | The programs for that, and those of upstream |

Each commit of this repository is a snapshot of a development repository, without its history. The tags `core-vX.Y.Z` are the releases.

## Development

```sh
npm ci --ignore-scripts
sh scripts/core-ci.sh model-data
npm run check
```

[CONTRIBUTING.md](CONTRIBUTING.md) says how a change comes in, and [SECURITY.md](SECURITY.md) how to report a vulnerability.

## License

MIT, as upstream: [LICENSE](LICENSE). These parts are Apache-2.0. They come from [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), and are changed:

| Part, in `plugins-local/` | License text |
| --- | --- |
| `hc-chat/engine/`, the chat engine | [LICENSE](plugins-local/hc-chat/engine/LICENSE) |
| `hc-start/extension/`, the extension of Pi | [LICENSE](plugins-local/hc-start/extension/LICENSE) |
| Parts of `hc-machines/ssh-config.ts`, `hc-roles/plan.ts`, `hc-start/layout.ts`, `hc-window/document.ts`, `quota/providers.ts`, `quota/values.ts`, `todos/day.ts` and `worktrees/folder-name.ts` | [the same text](plugins-local/hc-chat/engine/LICENSE) |

Some files hold parts of other projects under the MIT license. Each one has the notice in the file or beside it.
