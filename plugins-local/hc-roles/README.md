# Role models

Choose the model and the thinking level for each role in a space of `hc`, and start the agents with them. The roles are coordinator, researcher, worker, and reviewer. A coordinator is an agent that leads a space and gives work to the others. Only an owner of the Pi can use the plugin.

| You want to | Read |
| --- | --- |
| Choose the models, keep a set as a favorite, start the agents, or change the account | [Choose the role models and start the agents](docs/choose-and-start.md) |
| Know why a start is refused, or how old a number on the page is | [Reference](docs/reference.md) |
| Show a part of the plugin on another page, or test it | [Work on the role models](docs/develop.md) |

## Open it

Press the icon with people in the title bar. In the menu **More** of the bar, the entry is **Role models**.

| Page | Address |
| --- | --- |
| All spaces | `/?app=tenant.hc-roles.roles` |
| One space | `/-/<space id>?app=tenant.hc-roles.roles` |
| A space of another machine | `/-/<machine>/<space id>?app=tenant.hc-roles.roles` |

The window of `hc` also has the role models in its left rail.

## What it needs

- `hc` that runs on this machine. This plugin never starts it. If the page says that hc does not run although it does, set `HC_SOCKET` for the server of the Pi. The window has the rule for [where to look for hc](../hc-window/docs/develop.md#where-it-looks-for-hc).
- The program `herdr-role-set` of the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core), on the `PATH` of the Pi or in `~/.local/bin`. These pages call it the helper. Without it, you see the spaces, but you cannot choose a model or start.
- For the spaces of another machine, a connection of `hc` to it (`hc machine ls`), and the helper in `~/.local/bin` there.
- The plugin `tenant.hc-terminal` for the links to the terminals.
