# Start in hc

Start a shell or an agent in a terminal of `hc` (herdr-core), and rename, pin, move, or close a terminal. Only an owner of the Pi can use the plugin. The server refuses each other person and the agents of sessions.

| You want to | Read |
| --- | --- |
| Start a shell or an agent, or give an agent its first message | [Start a terminal or an agent](docs/start.md) |
| Rename, pin, move, or close a terminal | [Change or close a terminal](docs/change-or-close.md) |
| Write to a Pi in its chat, also to one that you start by hand | [Give a Pi its chat](docs/pi-chat.md) |
| Offer another program or model, or look up a label, a limit, or a file | [Reference](docs/reference.md) |
| Use the form or a question of this plugin on your page | [Use the start form from another plugin](docs/for-plugins.md) |
| Change the plugin or test it | [Work on the plugin](docs/develop.md) |

## Open it

- **On any page,** press **+** in the title bar. The form opens over the page.
- **With the list of all terminals,** choose **All terminals** in that form, or open `/?app=tenant.hc-start.start`.
- **With a folder of this machine in the form,** open `/-/~folder/<path>?app=tenant.hc-start.start`. The address starts nothing.

## What it needs

- `hc` that runs. This plugin never starts it. [The window of hc](../hc-window/README.md#start-hc) does. If the page says that hc does not run although it does, set `HC_SOCKET` for the server of the Pi. The window has the rule for [where to look for hc](../hc-window/docs/develop.md#where-it-looks-for-hc).
- The plugin `tenant.hc-terminal` to open a terminal from here. Without it, the form only names the new terminal.

## The chat of an agent

A Pi has a chat that takes text only with a chat extension: the one of this plugin, or the one of the Herdr app. For your Pi, see [which Pi has the extension](docs/pi-chat.md#which-pi-has-the-extension) and [the option to type](docs/pi-chat.md#type-the-option).

## How a terminal starts

A page for developers says [how a start works](docs/develop.md#how-a-start-works), and when a start that you send again can run twice.

## For other pages

Another plugin can show [the form and the questions](docs/for-plugins.md). When a page closes a shell by a key, [some work ends without a question](docs/for-plugins.md#close-by-key).
