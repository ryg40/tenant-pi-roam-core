# hc and Pi of the core edition

The core edition brings two programs beside Pi Roam: hc, which holds the terminals, and `pi`, the agent for a terminal. This page says how they get onto a computer. The full edition brings neither.

## The program hc

The source of hc (herdr-core) is in `programs/hc/`. It is a copy of the commit that `programs/hc.source` names. [Take over a newer hc](change-the-fork.md#take-over-a-newer-hc) has the steps for another commit.

### How hc gets onto a computer

`fork-install.sh local` and `desktop-install.sh mac --edition core` install hc when your account has none. Over SSH, the install only prints a command. A shell over SSH often has a shorter `PATH` than yours, and a second hc could hide the one that you use. Run the command in a shell of your own on that computer:

```sh
sh ~/.cache/tenant-pi-roam/channel-core/hc/install.sh
```

When the build has no hc for the system, the install names the source of hc instead. The command checks the program and puts it into `~/.local/bin/herdr-core`, with the link `hc`. If something is in the way, it changes nothing and says why:

| It finds | What happens |
| --- | --- |
| `hc` on `PATH` or in `~/.local/bin` | It prints the version of the release and ends |
| `HC_TERMINAL_ID` or `HC_SOCKET` is set, so the shell belongs to an hc | It prints the version of the release and ends |
| An `hc` or `herdr-core` in `~/.local/bin` that cannot run | It names the file and ends with exit code 1 |
| A `herdr-core` without the link `hc` | It prints the command that makes the link, and ends with exit code 1 |

No install starts, stops, updates, or removes an hc that is there. The removal of Pi Roam leaves hc too, because terminals can run in it. To start hc by hand, run `hc server start`. [Update hc](update.md#update-hc) has the command for a newer one.

### How a build makes hc

`fork-build.sh` builds hc only for the core, and only for the system of the computer that builds: Linux x64, or a Mac with Apple silicon. On each other computer it says that it has none, and goes on. On a Mac the program is signed ad hoc, so nothing asks for a certificate.

- The first build of a source takes several minutes. `CARGO_BUILD_JOBS=4` limits its jobs. A later build takes the finished program from `~/.cache/tenant-pi-roam/hc/`.
- `scripts/hc-tools` has the SHA-256 of Rust and Zig. They stay in `~/.cache/tenant-pi-roam/hc-tools/`. The build gets Ghostty from GitHub by its commit.
- The `cc` of the computer links the program and is not pinned. Another version of it makes a new build.
- You can delete both cache folders when no build runs.

## Pi for the terminal

The core has the npm package of `packages/coding-agent` inside Pi Roam, so an install, an update, and a removal of Pi Roam cover it. It runs with the Node of Pi Roam. A Pi that runs keeps the files of its build until the second update after its start.

- **The command.** The install makes the link `~/.local/bin/pi` only when `~/.local/bin` and `PATH` have no `pi`. The command starts each other `pi` that it finds on `PATH`, also one that you install later.
- **The Mac app** writes the command at each start of a Pi. `desktop-install.sh mac --edition core` makes the link by the same rule, and it works from the first start of the app.
- **In a terminal of hc,** the command gives Pi [the extension for its chat](../plugins-local/hc-start/README.md#the-chat-of-an-agent). It does not do so when the first argument is a command of Pi such as `install`, or `--agent-dir`. Another `pi` gets nothing from it.
- **`hc-start`** starts the `pi` that your shell finds. If there is none, it starts the one of the build.
- **The sign-in** is the one of Pi, `~/.pi/agent/auth.json`, and not that of Pi Roam. Type `/login` in Pi.
- **Images from the clipboard.** The package is the same for each system, so it has no native helpers. On macOS, Pi cannot read an image from the clipboard. On Linux it needs `wl-paste` or `xclip`.
- **`pi install npm:<package>`** needs an `npm` on `PATH`, because the Node of Pi Roam has none.
