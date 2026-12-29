# Pi and Pi Roam, a fork

This is a fork of [Pi](https://github.com/earendil-works/pi), a coding agent for the terminal, with Pi Roam, its web interface. It is the **core edition**: Pi, Pi Roam and [plugins for Pi Roam](plugins-local/README.md). It is not made, reviewed or supported by the makers of Pi.

Warning: the install commands of `pi.dev`, also those in the documents of upstream in this tree, install upstream Pi and not this fork.

## What you need

- Linux or macOS, on x86-64 or arm64.
- Node 26.15.1 or newer with its `npm`, and `git`, `jq`, `curl`, `tar`, `unzip`, `ar` and `c++` on `PATH`.
- For the build, a network connection to `github.com`, `registry.npmjs.org`, `nodejs.org`, `deb.debian.org`, `dl.earendil.com` and `pi.dev`, and for the model lists to `models.dev`, `openrouter.ai`, `ai-gateway.vercel.sh` and `integrate.api.nvidia.com`. When `deb.debian.org` does not have a file any more, the build asks `snapshot.debian.org`.
- On Linux x64 and on a Mac with Apple silicon, for the build of hc: also `cc` on `PATH`, on Linux `xz` too, 3 GB of free disk space, and a connection to `static.rust-lang.org`, `ziglang.org`, `index.crates.io`, `static.crates.io`, `deps.files.ghostty.org` and `codeberg.org`. The build brings its own Rust and Zig and changes none that you have. The first build of hc takes several minutes, and later builds take the finished program: [The program hc](docs/branches.md#the-program-hc).
- A browser: Chrome 126, Safari 26.2, Firefox 147, or newer.
- An account or an API key of a model provider.
- For Pi in the terminal, which comes with the install: `fd` and `ripgrep` (`rg`) on `PATH`. Without them the first start downloads the newest ones from GitHub, without a checksum. `PI_OFFLINE=1` stops this download.

## Install

```sh
git clone --branch core-v0.5.0 https://github.com/ryg40/tenant-pi-roam-core.git
cd tenant-pi-roam-core
sh scripts/setup-remotes.sh
sh scripts/fork-build.sh
sh scripts/fork-install.sh local
```

Warning: put no files and no links of your own into the program folder, `~/.local/share/pi/install`, or `~/Library/Application Support/Pi/Install` on macOS. It belongs to the program. An update deletes old builds there with all that is in them, and keeps nothing of it.

When an upstream Pi Roam is on the computer, the last command stops. `sh scripts/fork-install.sh --replace-edition local` replaces it. More: [docs/branches.md](docs/branches.md#build-and-install).

## First start

1. To type `pi-roam`, `pi` and `hc` without their folder, put `~/.local/bin` on `PATH`. This line does it for bash and zsh, now and for new shells, and only when the folder is not there:

   ```sh
   case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$PATH:$HOME/.local/bin"; printf '\nexport PATH="$PATH:$HOME/.local/bin"\n' >>"$HOME/.${SHELL##*/}rc" ;; esac
   ```

2. Run `~/.local/bin/pi-roam`. It starts the server on `127.0.0.1`, port 8799, and prints a sign-in link. For another port, first write `{ "port": 8860 }` into `~/.config/pi/server/default/pi.json`.
3. Open the link in a browser on this computer. Each further `pi-roam` prints a new link.
4. Home asks for a model provider. Choose one, sign in there or give an API key, then press **Continue** until the window of the terminals opens. **Show me around** is an extra tour.
5. The window starts hc, the program that holds the terminals. On Linux x64 and on a Mac with Apple silicon the install put hc into `~/.local/bin`, or left the hc that you had as it is. When the install printed something else about hc, do that first. On another system, install hc from [its source](https://github.com/ryg40/tenant-herdr-core).
6. For an agent in a terminal, run `pi`, or choose **Pi** in the form for a new terminal. A `pi` that you had before stays the one that starts. Pi in the terminal has its own sign-in, apart from that of Pi Roam: type `/login` at its first start.

From then on Pi Roam opens in the window. The house in its title bar leads to Home, and **Start app** in Preferences chooses another first page. An update from an older Core sets the window as the first page once. If you had chosen Home, choose it again.

### Project chats

Projects need the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core). The kit gives the terminal of a coordinator its role by itself. Core without the kit shows no project in Coding. You find your agents in the window, each under its space in the left rail, and on the page **Agents**, which the robot icon in the title bar opens.

Choose **Commandr** in the title bar or **Switch app… → Coding**. Open a project to chat with its coordinator. The number beside it shows other agents. Press **+** on the row to start one, or **New** above the projects to choose a folder. **Terminal** below a chat opens the agent's screen and the project's shells.

While Pi works, **Send after this turn** holds a message here. If you close the chat, it waits until you return. To change models, choose the model name above the box while Pi rests and the terminal input is empty.

When the kit names the previous coordinator at a [handoff](plugins-local/hc-chat/README.md#earlier-coordinators), scroll up to read earlier chats. **Take it along** copies unsent text into the new box without sending it. When a coordinator ends and the window still knows the session, **Resume** continues it.

The plugins of the window need no command. For one of the [others](#plugins), run the command that the install printed. `--pi <name>` takes another Pi than `default`.

When something does not work, run `sh scripts/fork-doctor.sh`. It only reads, and names each fault with its repair.

## Plugins

These are part of Pi Roam here. Each Pi has them from its first start, and an update of Pi Roam updates them:

| Needs | Plugins |
| --- | --- |
| Nothing more (`worktrees`: Git) | `notes`, `todos`, `worktrees`, `bar`, `torch-light`, `toasts` |
| hc. On Linux x64 and on a Mac with Apple silicon this release brings it, for other systems see [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core) | `hc-agents`, `hc-chat` (also `python3`), `hc-files`, `hc-machines`, `hc-start`, `hc-terminal`, `hc-window` |

Switch one off on the Plugins page, or with `pi-roam plugin off tenant.<name>`, for example `tenant.notes`. It stays off after an update.

You install these with a command, when you want them:

| Needs | Plugins |
| --- | --- |
| Nothing more | `tutorial-maker` |
| Git | `docsite` |
| hc, `python3`, and the plugins `hc-agents` and `hc-chat` | `phone-desk` |
| hc and tenant-pi | `hc-roles` |
| tenant-pi, from [tenant-pi-core](https://github.com/ryg40/tenant-pi-core) | `artifacts`, `configuratr`, `kit`, `quota`, `servr` |
| The full edition of tenant-pi for the tasks, hc for the notices | `owner-tasks` |
| An OpenViking server | `memory` |
| Jira Cloud or Data Center, or nothing for its demo | `jira-board` |

The tested version of tenant-pi is its tag `core/20261222-607a65f`. The desktop window [tenant-herdr](https://github.com/ryg40/tenant-herdr) shows the same terminals, and no plugin needs it. More: [plugins-local/README.md](plugins-local/README.md).

Warning: without tenant-pi and its configuration file, `kit` refuses each command of each agent. Leave it out then.

## Update

Warning: move your own files out of the [program folder](#install) first. The update deletes old builds with all that is in them.

Warning: from `core-v0.3.0` or older, first [copy the data of each Pi](docs/branches.md#go-back-to-the-build-before). The new version changes the search index, and an older version deletes it. Without the copy, a later return to the older version loses the search in archived sessions.

Warning: first send each answer that you typed to a question of an agent, or copy it. The reload after the update deletes it.

In the clone, with the tag of the newer release in place of `core-vX.Y.Z`:

```sh
git fetch origin tag core-vX.Y.Z
git switch --detach core-vX.Y.Z
sh scripts/fork-build.sh
sh scripts/fork-install.sh local
~/.local/bin/pi-roam restart
```

Then reload each open page of Pi Roam. A page from before the restart cannot start or resume an agent.

The restart also updates the plugins that are part of Pi Roam. For the plugins that you installed yourself, run the `plugin remove` and `plugin install` commands that the install printed. Until then the Pi keeps their old version. When you use `phone-desk`, install it again right after the restart: until then the Android app shows its agents without the names of spaces and roles.

The update leaves your hc as it is, because terminals run in it. When the install names a newer hc than yours, run this in a shell that is not in hc. Your terminals go on:

```sh
~/.local/bin/hc update --from "${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core/hc/hc-linux-x64"
```

On a Mac with Apple silicon the file is `hc-darwin-arm64`.

In an older release you installed each plugin yourself. After the update, Pi Roam uses its own copy of the plugins that are part of it. Their data and settings stay, and one that was off stays off.

`core-v0.5.0` is the next version after `core-v0.4.1`. A clone of 0.2.2 or newer updates with the commands above. Each user of 0.2.2 should update: 0.2.3 changed how text is shown on a terminal. `core-v0.2.3` and older versions cannot be installed for the first time any more, because the installer at `pi.dev` changed.

A clone of `core-v0.2.1` or older has another history: rename its folder, make a new clone with the commands of [Install](#install), and go on with the restart above. Sessions, sign-ins and settings stay. Then delete the old clone.

## Remove

```sh
c="${XDG_CACHE_HOME:-$HOME/.cache}/tenant-pi-roam/channel-core"
p=$(readlink ~/.local/bin/pi-roam)
sh "$c/install.sh" --uninstall && [ ! -e ~/.local/bin/pi-roam ] &&
  rm -r "$c" ~/.local/share/tenant-pi-roam &&
  [ "$(readlink ~/.local/bin/pi)" = "${p%/bin/pi-roam}/node_modules/@earendil-works/pi-coding-agent/pi" ] && rm ~/.local/bin/pi
```

The third line stops Pi Roam and removes the program. Only when the program is gone, the next one removes the build and the plugin files, and the last one the command `pi`, when it is the link of this install. When you answer no, or when another Pi of this install still runs, all of them stay. Your sessions, sign-ins and settings stay. `pi-roam paths` names their folders: run it before the removal when you want to delete them too.

This leaves an hc in `~/.local/bin`, because terminals can run in it.

## Calls to servers of upstream

| Program | Calls | Switch it off |
| --- | --- | --- |
| Pi Roam | `pi.dev`, for the model list of each built-in provider that you added: every 4 hours and at **Refresh** | Start it with `PI_ROAM_MODEL_CATALOG=off pi-roam`, and restart it in the same way. The models of the build stay |
| Pi in the terminal | `pi.dev`, at the start: the model lists. The check for a newer upstream version is off in the core; `PI_SKIP_VERSION_CHECK=0` switches it on | `PI_OFFLINE=1`. It also stops the update check of your Pi packages and the download of `fd` and `ripgrep` from GitHub |
| The build and the first install from it | `github.com/earendil-works/pi`, `pi.dev` and `dl.earendil.com`. [scripts/upstream-build](scripts/upstream-build) has the SHA-256 of each program that they take from the last two | None. There is no mirror setting for all of them: build once, then install from there |

The Mac app Pi Roam Core sets `PI_ROAM_MODEL_CATALOG=off` by itself. `sh scripts/desktop-install.sh mac` builds it, and puts hc and the command `pi` in place when you have none. [How to remove the app and that command](docs/branches.md#pi-roam-core-beside-the-full-edition). Its Pis, folders and port are apart from those of the command `pi-roam`: [Pi Roam Core beside the full edition](docs/branches.md#pi-roam-core-beside-the-full-edition).

For a company network, a proxy, the data on disk and what this release does not have: [docs/enterprise.md](docs/enterprise.md). Pi Roam uses `HTTPS_PROXY` only together with `NODE_USE_ENV_PROXY=1`.

`pi update` in the terminal refuses to update Pi itself, because it would install upstream.

Pi and Pi Roam do not use Radius, the hosted service of upstream. Its program `pi-env` is in the install, but the commands `pi-env install`, `enroll` and `agent`, which contact `radius.pi.dev`, are off. [What this does not cover](docs/branches.md#the-program-pi-env).

## Known limits

- Pi has no permission system of its own. It runs with the rights of the user who starts it. For a stronger limit, run it in a container or a virtual machine: [containerization.md](packages/coding-agent/docs/containerization.md).
- On macOS only a part of the plugins that use hc was tried, in a browser: the window starts hc, a shell and Pi run in it, and the shell goes on over a restart of Pi Roam. The pages of `hc-chat`, `hc-files` and `hc-machines` and the own window of the Mac app were not.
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
| `programs/hc/` | The source of hc, the program that holds the terminals |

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

`programs/hc/` is Apache-2.0 too: [LICENSE](programs/hc/LICENSE). It comes from [tenant-herdr-core](https://github.com/ryg40/tenant-herdr-core), a fork of [herdr-core](https://github.com/herdrdev/herdr-core), at the commit in [programs/hc.source](programs/hc.source), without the folder of its integration tests. That file also names the four files that `scripts/hc-sync.sh` changed. The program holds parts under other licenses: `hc --licenses` prints [the list](programs/hc/crates/herdr-core/THIRD-PARTY-NOTICES).

Some files hold parts of other projects under the MIT license. Each one has the notice in the file or beside it. The notice of pi-jira-board and jira-cli is in the [README of `jira-board`](plugins-local/jira-board/README.md#credits).
