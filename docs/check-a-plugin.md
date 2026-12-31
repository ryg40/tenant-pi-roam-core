# Check, try, and install a plugin

This page has the commands for a plugin in `plugins-local/`: its check, a test Pi, and the install on your own Pi. You need Node 26.15.1 or newer, with its `npm`, on `PATH`. Run the commands in the root of the checkout or worktree that has the plugin.

## Make a local release

The check and the test Pi need a local release, a Pi Roam built from this checkout. Make it again only after a change in `packages/` or `apps/roam`.

Warning: these commands overwrite the release folder, which all checkouts of your account share. A test Pi that runs from it loses its program files. First stop each test Pi with `sh plugins-local/try.sh stop`. If you started it with `TRY_DIR`, give the same `TRY_DIR` again.

```sh
npm ci --ignore-scripts &&
    sh scripts/core-ci.sh model-data &&
    sh scripts/core-ci.sh release ~/.cache/tenant-pi-roam/plugin-dev/release
```

To keep the shared folder as it is, write another folder in the last line, new or empty and outside the repository. Then give that folder to `check.sh`, and to `try.sh` in `TRY_RELEASE`.

The last line also loads the `pi-env` programs of upstream for all systems and checks each one by its SHA-256. They fit only while [the source of the daemon](install-reference.md#what-the-build-takes) is that of upstream.

## Check and test

```sh
sh plugins-local/check.sh hc-agents ~/.cache/tenant-pi-roam/plugin-dev/release
```

Write the folder name of your plugin in place of `hc-agents`. Where systemd can set a limit, the tests may use 6 GB of memory. `PLUGIN_TEST_MEMORY=8G` before the command gives them more. If the command itself runs with a memory limit, the tests stay in that limit, and only a smaller `PLUGIN_TEST_MEMORY` counts.

## Try it in a test Pi

Warning: a test Pi shows the real terminals, tasks, and files of this computer. What you type or answer there is real.

```sh
sh plugins-local/try.sh start hc-agents hc-terminal
```

The command starts a Pi apart from your own, with the plugins that you name, and prints a sign-in link. Without a name it takes all plugins, also `kit`, which [needs tenant-pi](../plugins-local/README.md#try-it).

- `sh plugins-local/try.sh link` prints a link for one more browser.
- `sh plugins-local/try.sh stop` stops the test Pi and keeps its folder for the next start.

## Install it on your Pi

Your Pi must run. It reads the folder in place, so use a checkout that stays on a branch with the plugin, and no worktree that you remove later. On a computer without a checkout, use [the folders that the install unpacks](install-reference.md#plugins-of-a-build).

If you start Pi Roam with `--pi` or `--dir`, use the same option on each `pi-roam` command.

Warning: before you install `kit`, [write its configuration file](../plugins-local/kit/README.md#configuration). Without it, no agent of this Pi can run a command.

```sh
pi-roam plugin install "$PWD/plugins-local/<name>"
```

- After a change, run `pi-roam apply`.
- To take the plugin off, run `pi-roam plugin remove` with the same folder.

An installed core refuses a folder of a plugin that [it has built in](core-edition.md#built-in-plugins). Use `try.sh` for such a plugin. The local release has none of them built in.
