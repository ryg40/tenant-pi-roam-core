# Machines of hc

This page lists the computers that `hc` (herdr-core) on the computer of the Pi knows, their state, and how many terminals and agents run on them. Only an owner of the Pi can use the page. The server also refuses the agents of sessions.

| You want to | Read |
| --- | --- |
| Connect a computer over SSH, log in again, rename it, or forget it | [Connect a machine](docs/connect.md) |
| Change the plugin or test it | [Work on the plugin](docs/develop.md) |

## Open it

Press **Machines** in the title bar. With the plugin `tenant.bar`, it is behind **Pages**. The address is `/?app=tenant.hc-machines.machines`.

The left rail of [the window of hc](../hc-window/README.md) shows the same machines in its block **Hosts**. Press a line there to open this page.

## Read the list

- `hc` can take about a minute to notice that a cable is out. Until then, the machine counts as connected.
- For a machine that is not connected, the version of `hc` is the one of the last connection.
- If the `hc` there is older, run `hc machine update <name>` in a terminal of the computer of the Pi. It installs the version of this computer there and restarts `hc`. The terminals there keep running.

## Send a file to a machine

This page sends no files. Drop a file of at most 8 MB that is not empty on a terminal of that machine in [the terminal page](../hc-terminal/README.md). Or run `hc put <terminal> <file>`, which prints where the file landed.

## What it needs

`hc` must run on the computer of the Pi. This plugin never starts it. [The window of hc](../hc-window/README.md#start-hc) does. If the page does not find a running `hc`, set `HC_SOCKET` for the server of the Pi, by the rule for [where to look for hc](../hc-window/docs/develop.md#where-it-looks-for-hc).

The plugin was tried on Linux only.
