# Window of hc

The window shows the spaces, tabs, and splits of `hc` (herdr-core) in one page of Pi Roam, with the live terminals and the chats of the agents in them. You find an agent, type in its terminal, start another one, and open a page of Pi Roam beside it. Only an owner of the Pi can open the window.

| You want to | Read |
| --- | --- |
| Find, start, arrange, or close a terminal, on a computer or on a phone | [Work in the window](docs/work.md) |
| Open Notes, Artifactr, or another page beside a terminal | [Open a page beside a terminal](docs/open-a-page.md) |
| Chat with the agent that leads a project | [Work on a project in Coding](docs/coding.md) |
| See all agents of a space at one time | [See the team of a space](docs/team.md) |
| Know why your keys go nowhere | [Which terminal gets your keys](docs/keyboard.md) |
| Change the keys, the list of pages, the widths, or the order of the spaces | [Change what the window shows](docs/change-the-window.md) |
| Look up a key, an address, a menu entry, a width, or a limit | [Reference](docs/reference.md) |
| Show a page or a part of your plugin in the window | [Show your plugin in the window](docs/for-plugins.md) |
| Know what the window writes into the layout of `hc` | [The shared layout](docs/shared-layout.md) |
| Change the window, test it, or install it | [Work on the window](docs/develop.md) |

## Open the window

Press **Window of hc**, the icon with columns in the title bar.

- **In Pi Roam Core,** the window is the first page of an owner. After the first run, `/`, **Coding** on Home, and **Continue** open it at the terminal that you used last. To get back to Home, press **Home**, the house in the title bar. For the coding app, choose **Switch app…** in the command menu, then **Coding**. An owner can choose another **Start app** for everyone in Preferences. A person who is no owner starts on Home.
- **In the full edition,** Pi Roam starts on Home, and **Coding** there opens the coding app.

## What it needs

- `hc` on the computer of the Pi.
- The plugin `tenant.hc-terminal` for the terminals, and `tenant.hc-chat` for the chats.
- The plugin `tenant.hc-start` to start, split, rename, move, and close terminals.

Without one of these plugins, its buttons and views are not there. The Herdr app, the desktop window for the same terminals, is not needed. Both can run at the same time.

## Start hc

If `hc` does not run, press **Start hc**. In Pi Roam Core, the window starts it by itself the first time. If `hc` is not installed, the page shows how to get it.

When `hc` has no terminal, press **Terminal** for a shell, or **Pi**. Both start in your home folder.

If the page says that `hc` does not run although it does, set `HC_SOCKET` for the server of the Pi. The page for developers says [where the window looks for hc](docs/develop.md#where-it-looks-for-hc).

## Projects in Coding

Coding lists your projects above the sessions. A project is a space with an agent in charge: its coordinator, or without roles the agent in its oldest terminal. [Who is in charge](docs/coding.md#who-is-in-charge) has the whole rule, and [Work on a project in Coding](docs/coding.md) shows what you can do there.
