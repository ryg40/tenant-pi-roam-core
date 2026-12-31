# Pi and Pi Roam, a fork

This is a fork of [Pi](https://github.com/earendil-works/pi), a coding agent for the terminal, with Pi Roam, its web interface. It is the **core edition**: Pi, Pi Roam, and [plugins for Pi Roam](plugins-local/README.md). The makers of Pi do not make, review, or support it.

Warning: the install commands of `pi.dev` install upstream Pi and not this fork. The documents of upstream in this repository name these commands too.

## New in core-v0.8.0

- **[The pages of tenant-pi](docs/plugins.md#pages-that-wait-for-tenant-pi)**, such as Artifactr and Travelr, are part of Pi Roam now. They show by themselves when tenant-pi is on the computer. Artifactr and Docsite-Internal run the scripts of an HTML page as soon as you open it. Open only pages that you trust.
- **[Architecture](plugins-local/architecture/README.md)** is a new page for an inventory of what you run, in tables.
- **[Diagram Creator](plugins-local/diagram-creator/README.md)** is a new page that draws a diagram from the tables of Architecture.
- **[Jira board](plugins-local/jira-board/docs/work-with-tickets.md):** in a service project, a comment is now an internal note that only your team reads. Press **Reply to customer** to answer the customer. An open ticket shows more fields, and you can change those of your administrator there.
- **[A Pi that you start by hand](plugins-local/hc-start/docs/pi-chat.md)** in a terminal of hc can have a chat that takes your text.
- **[A chat](plugins-local/hc-chat/docs/what-stays.md#when-no-agent-runs-in-the-terminal)** says when its agent ended or no longer names its session. Your text stays in the box.
- **[Typed letters](plugins-local/hc-terminal/docs/typed-text.md)** in an agent stay in view for up to 5 seconds on a slow link.
- **[Notes](plugins-local/notes/README.md#write-and-read)** can show a note as rendered Markdown.
- **[Video Creator](plugins-local/tutorial-maker/README.md)** is the new name of the page Video Maker.

If you used the Jira board of 0.5.0 with a real Jira, read [Update Pi Roam](docs/update.md) before you install.

## What you need

- Linux or macOS, on x86-64 or arm64.
- Node 26.15.1 or newer with its `npm`.
- `git`, `jq`, `curl`, `tar`, `unzip`, `ar`, and `c++` on `PATH`.
- A network connection for the build. A company network must allow [the addresses that the build contacts](docs/enterprise.md#addresses-that-the-build-contacts).
- `python3` on `PATH`, for the chat with your agents in Pi Roam.
- A browser: Chrome 126, Safari 26.2, Firefox 147, or newer.
- An account or an API key of a model provider.
- `fd` and `ripgrep` (`rg`) on `PATH`, for Pi in the terminal. Without them, its first start downloads the newest versions from GitHub and checks no checksum. `PI_OFFLINE=1` stops this download.

On Linux x64 and on a Mac with Apple silicon, the build also makes hc, the program that holds the terminals. For that you need `cc` on `PATH`, on Linux also `xz`, and 3 GB of free disk space. The first build of hc takes several minutes. Later builds take the finished program. The build brings its own Rust and Zig and changes none that you have. [The program hc](docs/hc-and-pi.md#the-program-hc) has the details.

## Install

Warning: put no files and no links of your own into the program folder. An update deletes old builds there with all that is in them. The folder is `~/.local/share/pi/install`, or `~/Library/Application Support/Pi/Install` on macOS.

1. If you want the pages for tenant-pi, such as Artifactr and Travelr, [install tenant-pi first](docs/plugins.md#install-tenant-pi-first).
2. Get the source, build it, and install it:

	```sh
	git clone --branch core-v0.8.0 https://github.com/ryg40/tenant-pi-roam-core.git &&
	    cd tenant-pi-roam-core &&
	    sh scripts/setup-remotes.sh &&
	    sh scripts/fork-build.sh &&
	    sh scripts/fork-install.sh local
	```

3. If the last command stops because an upstream Pi Roam is on the computer, replace that one:

	```sh
	sh scripts/fork-install.sh --replace-edition local
	```

4. Go on with [the first start](docs/first-start.md).

[Build and install](docs/install.md) describes the options, other computers over SSH, and what you do when an install stops. On a Mac you can also build [the app Pi Roam Core](docs/desktop-window.md#on-a-mac). Its [data and port](docs/install-reference.md#folders-of-the-mac-apps) are apart from those of the command `pi-roam`.

## Plugins

Most plugins are part of Pi Roam here and need no install. The two plugins for Jira are off until you switch them on. The pages for [tenant-pi](https://github.com/ryg40/tenant-pi-core), such as Artifactr and Travelr, [show when you have it](docs/plugins.md#pages-that-wait-for-tenant-pi). [Install tenant-pi before Pi Roam](docs/plugins.md#install-tenant-pi-first). [The plugins of the core](docs/plugins.md) says what each one needs, and how to switch it on or off.

## Update

Read the warnings in [Update Pi Roam](docs/update.md) before you start, because an update can delete data that you did not copy.

## Remove

Follow [Remove Pi Roam](docs/remove.md). Your sessions, sign-ins, and settings stay.

## Known limits

- Pi has no permission system of its own. It runs with the rights of the user who starts it. For a stronger limit, run it in [a container or a virtual machine](packages/coding-agent/docs/containerization.md).
- Nobody tried this release on macOS. An earlier version was tried there in a browser, with only a part of the plugins that use hc. The window started hc, a shell and Pi ran in it, and the shell went on over a restart of Pi Roam. The pages of `hc-chat`, `hc-files`, and `hc-machines` and the window of the Mac app were not tried.
- Pi Roam on Windows is not finished, and this fork has no install for it.
- There are no builds to download. When upstream changes or removes a file that the build takes, nobody can build an old release any more. Then take the newest one.

## What is different from upstream

- This fork includes the plugins in `plugins-local/`.
- The fork does not use [Radius](docs/radius.md), the hosted service of the makers of Pi.
- Nobody can sign in with the Google AI Ultra plan, because a fork needs [its own client](docs/branches.md#terms-of-upstream) for that.
- Some built-in plugins are [off until you switch them on](docs/core-edition.md#parts-that-are-off).
- `.github/workflows/` has [the workflows of this fork](docs/checks-of-the-core.md#workflows), and none of upstream.

Each change is in [Local changes to upstream files](docs/upstream-changes.md).

## Where to read on

| Page or folder | Holds |
| --- | --- |
| [First start](docs/first-start.md) | The steps from the install to your first agent |
| [Project chats](docs/project-chats.md) | How you chat with the agent that leads a project |
| [Use in a company](docs/enterprise.md) | What the programs contact, what they keep on disk, and what this release does not have |
| [The terminal agent](packages/coding-agent/README.md) | The guides for Pi in the terminal. `packages/` has Pi and its libraries |
| [Pi Roam](apps/roam/docs/README.md) | The documents of Pi Roam, for people who change it. Its source is in `apps/roam/` |
| [Branches and builds](docs/branches.md) | How this fork is built and released. The programs for that are in `scripts/` |
| [Contributing](CONTRIBUTING.md) | How a change comes in, and the commands for development |
| [Security policy](SECURITY.md) | How to report a vulnerability |
| `programs/hc/` | The source of hc |

Each commit of this repository is a snapshot of a development repository, without its history. The tags `core-vX.Y.Z` are the releases.

## License

MIT, as upstream: [LICENSE](LICENSE). Some parts are under Apache-2.0, the SIL Open Font License 1.1, or CC0 1.0: [What each license covers](docs/licenses.md).
