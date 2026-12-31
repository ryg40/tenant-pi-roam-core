# Terminal of hc

Use a live terminal of `hc` (herdr-core) in a page of Pi Roam, on a computer or on a phone. Only an owner of the Pi can use it. The page does not start, end, or label a terminal. When you close the page, the program runs on.

| You want to | Read |
| --- | --- |
| Type, copy, paste, send a file, open a link, or change the size of the letters | [Work in a terminal](docs/work.md) |
| Use the terminal below a project chat | [Use the terminal below a chat](docs/below-a-chat.md) |
| See typed letters at once on a slow link, also in a shell | [Show typed text at once](docs/typed-text.md) |
| Go on after a lost link, or know why the terminal takes no input | [When the link is lost](docs/lost-link.md) |
| Know why the text is small, or which window sets the size | [Whose size a terminal has](docs/size.md) |
| Look up a key, a limit, a command, or what is stored | [Reference](docs/reference.md) |
| Link to a terminal, or show one on your page | [Use the terminal from another plugin](docs/for-plugins.md) |
| Change the plugin or test it | [Work on the plugin](docs/develop.md) |

## Open a terminal

Press **Terminals of hc** in the title bar, then the address of the terminal. The window of `hc` shows [several terminals on one page](../hc-window/README.md).

| Page | Address |
| --- | --- |
| The list of the live terminals | `/?app=tenant.hc-terminal.terminal` |
| The terminal `t7` of this machine | `/-/t7?app=tenant.hc-terminal.terminal` |
| `t7` on the machine `laptop` | `/-/laptop/t7?app=tenant.hc-terminal.terminal` |

`hc ls` shows the address of each terminal. The name of a terminal is no address, because `hc` can give it to another terminal later.

## What it needs

The plugin needs `hc` that runs, and never starts it. [The window of hc](../hc-window/README.md#start-hc) does. There is no settings file.

If the page says that hc does not run although it does, set `HC_SOCKET` for the server of the Pi. The window has the rule for [where to look for hc](../hc-window/docs/develop.md#where-it-looks-for-hc).

## Size: the page and a Herdr window

Another page explains [whose size a terminal has](docs/size.md) when several windows show it.

## A lost link

What you typed before the loss can still run. Read [what to do](docs/lost-link.md) before you type again.
