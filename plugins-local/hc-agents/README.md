# Agents of hc

This page lists the agents in the terminals of `hc` (herdr-core), on this computer and on each machine that `hc` is connected to. You see which agent waits for you, which one is done, and which ones work. Only an owner of the Pi can read the list.

| You want to | Read |
| --- | --- |
| Hear or see it when an agent needs you | [Sound and notices](docs/notices.md) |
| Change the plugin or test it | [Work on the plugin](docs/develop.md) |

## Open it

Press **Agents**, the robot icon in the title bar. The number beside it counts the agents that need you.

Press the title of an agent to open its terminal, or the icon beside the title to open its chat. The terminal needs the plugin `tenant.hc-terminal`, and the chat needs `tenant.hc-chat`. Without the plugin, there is no link.

The left rail of [the window of hc](../hc-window/README.md) can show the same groups in its block **Agents**, which has [a switch](../hc-window/docs/change-the-window.md#show-or-hide-parts).

## What the groups mean

| Group | The agent |
| --- | --- |
| **Needs you** | Waits for you, or reported an error |
| **Done, not seen** | Ended a turn, and nobody looked at it yet |
| **Working** | Works on a turn |
| **Idle** | Ended its turn, and somebody looked. A helper without a pane of its own, whose parent still runs, comes here without a look |

In a group, pinned agents come first, then the newest change. A terminal without an agent is not in the list.

Without a label `herdr.seen`, a finished agent starts in **Idle**. It enters **Done, not seen** only if this plugin saw it work or wait for you before it stopped.

If a machine does not answer, a line names it, and its agents are not in the list.

## A look clears "done"

An agent goes from **Done, not seen** to **Idle** when an owner looks at its terminal or its chat in Pi Roam. The mark is in `hc`, so the Herdr app shows it too. It is the only thing that this plugin writes to `hc`.

A look counts when the window has the focus and a part of the terminal or chat is visible in it. These do not count:

- the list of the agents
- a terminal or a chat that lost its link
- a chat that is empty, that is a guess, or that shows the screen of the terminal

You can mark an agent as unread in Herdr. Once a tab here has marked a turn as read, it does not mark that turn again while you keep the agent in view.

## Commandr

Commandr is the coordinator that directs the others. A coordinator is an agent that leads a space and gives work to other agents. Commandr stands at the top of the page in every state, and in none of the groups. The number in the title bar and the notices count it like each other agent. In the block of the window, it stands in the group of its state.

The page takes each coordinator in a space with the name `commandr`, on any connected machine. If two run, it shows both. [Which agent is Commandr](docs/develop.md#which-agent-is-commandr) has the exact rule.

## What it needs

`hc` must run on the computer of the Pi. This plugin never starts it. [The window of hc](../hc-window/README.md#start-hc) does. If the page does not find a running `hc`, set `HC_SOCKET` for the server of the Pi, by the rule for [where to look for hc](../hc-window/docs/develop.md#where-it-looks-for-hc).
