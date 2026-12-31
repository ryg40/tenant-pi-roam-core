# Memory

This plugin shows what your agents remember in OpenViking, a server that keeps the memories of agents. Only an owner of the Pi can open them, and the plugin changes none.

| You want to | Read |
| --- | --- |
| Connect the page, or see the memories of another key | [Set up the memory](docs/set-up.md) |
| Look up an address, a limit, what is sent, or what is kept safe | [Reference](docs/reference.md) |

## Use it

- **Find a memory.** Press **Memory** in the title bar. The newest memories stand first. Choose a **Project** and a **Kind**, or search. **Meaning** finds at most 30 memories that are near your words. **Text** finds the exact words.
- **Search beside a session.** Choose **Memory** in the **+** menu of the session. The panel offers the name of the session as the first search. The name goes out only when you search.
- **See new memories.** Press **Read again**. The page reads nothing by itself while it is open.

The line above the list names the server, its version, and the user of the key. If you miss memories, look at this user first: [a key shows only the memories of its own user](docs/set-up.md#when-you-miss-memories).

The page is light, also on a dark device, until you choose the theme **Dark** in Preferences.

## Open in the browser

The button with the globe opens the memory page of servr, the web app of tenant-pi. A search stays the same there. A memory and a project open the start of that page. servr asks for its own sign-in, and the link has no token. The button is there only when the key `publicOrigin` in `tenant-servr/config.json` on this computer is an `https` address. The file lies in the `XDG_CONFIG_HOME` of the Pi server if that is an absolute path, else in `~/.config`.

## Check the plugin

`sh plugins-local/check.sh memory <release folder>` checks and tests a copy of the plugin. Three files must stay [the same as in other plugins](../configuratr/docs/develop.md#keep-these-files-the-same).
