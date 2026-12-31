# Connect a machine

This page shows how you connect another computer to `hc`, log in again, rename it, and forget it. The Herdr app shows the same machines.

## Before you begin

- The account of the Pi must reach the computer with `ssh <host>`, without a question for a password or a code.
- `hc` must be installed there. The page copies no program.

If one of the two is missing, connect the computer [from a terminal](#connect-from-a-terminal).

## Connect from the page

1. Open [**Machines**](../README.md#open-it).
2. Under **Host**, choose a host from the SSH configuration of the Pi. For another one, choose **Another host…** and type a name, an address, or `user@host:port`. If there is nothing to choose, type it under **Host name**.
3. Press **Connect**. This also starts `hc` there, if it does not run.
4. Wait for the result. `hc` gives up after about 20 seconds. You can leave the page meanwhile.

`hc` keeps the machine in its list, and tries to connect again after a loss. If SSH asks something then, log in [from a terminal](#connect-from-a-terminal).

If the Pi restarts during the try, `hc` goes on. Look for the machine in the list.

The hosts are the first usable name of each `Host` line in `~/.ssh/config` and its included files, without patterns and machines that are listed already. The page does not read `Match` blocks, or an `Include` with a variable or a `%` sign. Type such a host.

## Connect from a terminal

Run these commands in a terminal of the computer of the Pi. The page never asks for a password, a code, or a host key. It shows the command instead.

Warning: If SSH does not trust the key of the computer, compare the key with the real one before you accept it.

| The machine | Command |
| --- | --- |
| Is not in the list | `hc machine add <host>`. It asks before it copies `hc` there |
| Is in the list and needs a login, or its host key is not trusted | `hc machine login <name>` |
| Is in the list, and `hc machine ls` says `needs an hc update` | `hc machine update <name>` |

## Rename or forget a machine

Warning: If you forget a machine, your last login there can end. Some Linux computers then stop your programs, and unsaved work in the terminals is lost. Save your work there first.

`hc machine ls` shows `! stops at logout` if `hc` knows that a computer does this. A lost connection can have the same effect. To prevent it, run `sudo loginctl enable-linger -- <user>` there once, with the name of your account there.

1. Press ⋯ beside the machine.
2. To rename it, change **Name here**, and press **Save the name**. Links with the old name stop working.
3. To forget it, press **Forget this machine**, then **Forget**. Links to its terminals stop working until you connect the machine again with the same name.

If the server finds another name or address for the machine, or no longer finds it, it refuses the change. Close the sheet, and look at the list again.
