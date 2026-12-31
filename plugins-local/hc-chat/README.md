# Chat of hc

The chat of hc shows the agents that run in the terminals of `hc` (herdr-core), and the chat of each one, live. You read what an agent does, send it a message, answer its question, and stop its work. Only the owners of the Pi can read the chats or write in them.

| You want to | Read |
| --- | --- |
| Write to an agent, add a picture, or stop the agent | [Send a message to an agent](docs/send.md) |
| Know what to do when a message did not go | [When a message does not go](docs/send.md#when-a-message-does-not-go) |
| Find a chat, read it, or answer a question | [Read a chat and answer a question](docs/read-and-answer.md) |
| Know where your text is after a reload, an end, or a handoff | [What stays](docs/what-stays.md) |
| Look up a state, an order, or a limit | [Reference](docs/reference.md) |
| Use the chat from another plugin | [Use the chat from another plugin](docs/for-plugins.md) |
| Change the program that reads the terminals | [The chat engine](docs/engine.md) |
| Change the page, test it, or install it | [Work on the chat](docs/develop.md) |

## Open a chat

Press **Commandr** in the title bar. When this Pi has Coding and the plugin `tenant.hc-window`, the link opens Commandr in Coding, at `/-/~hc/commandr?app=pi.coding.app`. Else it opens the first page of this table:

| Page | Address |
| --- | --- |
| Commandr, or the inbox while there is none | `/?app=tenant.hc-chat.chat` |
| Inbox: the list of the agents | `/-/~list?app=tenant.hc-chat.chat` |
| Chat of the terminal `t7` | `/-/t7?app=tenant.hc-chat.chat` |
| Chat of `t7` on the machine `laptop` | `/-/laptop/t7?app=tenant.hc-chat.chat` |

Commandr is the coordinator that directs the others. A coordinator is an agent that leads a space and gives work to other agents. The reference says [how the page finds Commandr](docs/reference.md#which-chat-the-start-address-shows).

In the core edition, only Pi has a chat. Another agent links to its terminal there.

## What it needs

- `hc` and `python3` on the `PATH` of the Pi. It needs no Herdr app and has no settings.
- A Pi agent that names its chat, so that you can write to it. Start it with **+** in the title bar, the button of the plugin `tenant.hc-start`. A Pi that you start by hand does so too when [it loads the extension of that plugin](../hc-start/README.md#the-chat-of-an-agent). The `pi` of the core edition loads it by itself in a terminal of hc. Without the extension, you can only read its chat.
- For the links to the terminals, the plugin `tenant.hc-terminal`.

If the page says that hc does not run although it does, set `HC_SOCKET` for the server of the Pi. The engine page says [where the chat looks for hc](docs/engine.md#where-it-looks-for-hc).

## In Coding

Coding shows one project with the chat of the agent that leads it, without the inbox. A chat that you can only read, or that lost its link, stays there. An agent without a chat opens in its terminal when the plugin `tenant.hc-terminal` is on, but not while the page still offers a text of yours.

At a handoff, another coordinator takes over the project. Its chat opens by itself, unless you have work left in the old chat. The page then offers **Open the new chat**. Your unsent text comes with **Take it along**. [What happens at a handoff](docs/what-stays.md#at-a-handoff) says when each of them shows.

## Earlier coordinators

After a handoff, scroll up or press **Show earlier messages** to read the chats of the coordinators before this one. [Read the chats before a handoff](docs/what-stays.md#read-the-chats-before-a-handoff) says what you see and what can be missing.

## License

The chat engine in `engine/` has the license Apache-2.0, not that of this repository: [engine/LICENSE](engine/LICENSE).
