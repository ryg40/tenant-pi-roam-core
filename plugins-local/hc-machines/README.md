# Machines of hc

One page with the computers that hc (herdr-core) on the Pi's computer reaches, their state, and what runs on them. An owner can connect one over SSH, rename it and forget it. Only an owner sees it: the server refuses each other person and each session's agent.

The page is `/?app=tenant.hc-machines.machines`. Its link is in the title bar, or behind "Pages" with `tenant.bar`.

## What it shows

This computer is the first row. A row says how the machine is reached, whether it is connected, its version of hc beside the one here, and the count of live terminals and of those with an agent.

- A machine that is not connected shows since when and why. Its terminals are "not known now", and its version is the one of the last connection.
- hc tells no time for a connected machine, so the page shows none.
- When the versions differ, the page only says so. It has no update and no restart: use `hc machine update <name>` in a terminal.
- Without a link to hc, or without the page's connection to Pi, no row shows.
- hc itself can take about a minute to notice that a cable is out. Until then it calls the machine connected.

The plugin talks to the local core over its Unix socket (`HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<HC_SESSION or default>.sock`) and never starts a core. It reads every 2 seconds while a page shows the machines, and not at all without one.

Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## In the window

`tenant.hc-window` shows the block "Hosts" in its left rail: the component `rail-panel` of this plugin, without props. It has a line for each machine, this computer first, with the counts of its agents and terminals. A machine that is not connected has its state in place of the counts. The tooltip has the rest, also since when. A press opens the page.

The block has no load, no memory and no ports, which Herdr shows there: this plugin does not read them. It reads hc by the same reader as the page, and only while it shows.

## Connect a machine

The form offers the hosts of `~/.ssh/config` of the Pi's account, names only, also through `Include`, and takes a free host name. It offers the first usable name of a `Host` line. It leaves out patterns, and hosts that are in the list already.

What hc does on the press (`machine.add`):

1. It runs `ssh <host>` with `BatchMode=yes`, so ssh asks nothing.
2. It runs the hc that is installed there. That starts the core there when none runs.
3. It keeps the machine in its list and connects again after a loss. Herdr shows the machine too.

It copies no program to the other computer and gives up after about 20 seconds. One try goes on at a time. The try belongs to the server: a page that was reloaded or lost its link shows how it goes on, and never sends it again. A failed try stays on the page until "Close" or the next try. It also goes away when a machine with that address appears in the list and was not there at the try, for example after `hc machine add` in a terminal.

The page takes no password, no code and no host key. For these, and when hc is missing there, it shows the command for a terminal, with a link to `tenant.hc-start` when that plugin is there:

| Case | Command |
| --- | --- |
| The machine is not in the list yet | `hc machine add <host>`. It can ask, and it asks before it copies hc there. |
| The machine is in the list and lost its login | `hc machine login <name>` |

## Safety

- A host is a name, an address or `user@host:port`. The server refuses anything else before hc gets it: a `-` at the start or after the `@`, a space, a sign of a shell. The page offers no `--via` command, no session and no other option.
- hc gets each value in a JSON message over its socket. No shell and no `hc` program runs.
- A rename and a forget name the machine by the id of its core, with the name and the address that the page showed. The server reads the list again first and refuses when one differs.
- Forget changes only the list here. The terminals there keep running.
- The plugin writes no log line with a host, an address or a user name.

## Where hc 0.1.22 differs from its help

- `hc machine add` without a terminal, and `machine.add` over the socket, never offer to copy hc. Only a terminal does.
- `hc machine login` knows only machines of the list. For another host, hc itself names `hc machine add`.
- hc has no error of its own for an unknown or changed host key. It is `unreachable` with the last line of ssh, so the plugin looks for "host key" in that line.
- A host that leads to a machine of the list is refused as "a copy". The page says that it is in the list already.
- `machine.rename` and `machine.rm` take a name only. So a change between the check of the id and the call, some milliseconds, is not seen.

## Limits

- `Match` blocks of the SSH configuration are not evaluated, and `Include` with a variable or a `%` sign is not followed.
- When the Pi restarts during a try, its result is lost. hc goes on, and the list shows the machine when it worked.
- Tried on Linux only.

## Develop

`sh plugins-local/check.sh hc-machines <release folder>` checks and tests it in a copy.
