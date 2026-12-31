# Work on the plugin

This page says how you check it, how it reads and changes `hc`, and where `hc` can surprise you.

`sh plugins-local/check.sh hc-machines <release>` checks and tests the plugin in a copy, against a local release.

## How it reads

The plugin talks to the local core over its Unix socket. It reads every 2 seconds while a page or the block **Hosts** shows the machines, and not at all without one. The block is the component `rail-panel`, without properties. `tenant.hc-window` has a copy of its declaration.

## How it connects a machine

The plugin calls `machine.add`. `hc` then runs `ssh` with `BatchMode=yes`, so SSH asks nothing.

One try goes on at a time. It belongs to the server, so a page that was reloaded shows the same try and never sends it again. A failed try stays until **Close** or the next try. It also goes away when its host is new in the list.

## What it refuses

- **A host that could be an option or a command.** `isHost` in `own.ts` takes only a name, an address, or `user@host:port`. It refuses a `-` at the start or after the `@`, a space, and a sign of a shell. The page offers no other option of `hc`, such as `--via` or a session.
- **A shell.** `hc` gets each value in a JSON message. The plugin starts no program.
- **A change of another machine.** A rename and a forget carry the ID of the core, the name, and the address that the page showed. The server reads the list again first, and refuses when one differs. `machine.rename` and `machine.rm` take only a name, so a change in the milliseconds after that check is not seen.
- **A log line** with a host, an address, or a user name. Write none.

## What can surprise you in hc 0.1.24

- `machine.add` over the socket, and `hc machine add` without a terminal, never offer to copy `hc`.
- `hc machine login` knows only machines of the list.
- `hc` has no error of its own for an unknown or changed host key. It gives `unreachable` with the last line of SSH, so the plugin looks for "host key" in that line.
- `hc` refuses a second address of a known core as "a copy" of that machine.
