# To-do

This page has a to-do list for each project, as the panel "To-do" of the Herdr app has. Only the owners of the Pi can read and change the lists. All owners see the same ones, and the agent of a session sees none.

| You want to | Read |
| --- | --- |
| Add a to-do, give it a date, or send it to an agent | [Work with your lists](docs/lists.md) |
| Take a list over from the Herdr app, or give one back | [Import and copy a list](docs/import-and-copy.md) |
| Know which list a folder has, or look up an address or a limit | [Reference](docs/reference.md) |

## Open it

- **All lists.** Press the tick icon in the title bar. It shows the number of late to-dos.
- **Beside a session.** Press **+**, then **To-do**. You see the list of the folder in which the session works.
- **From a terminal.** In the window of `hc`, choose **To-do list of its folder** in the menu of the terminal.

## What it needs

The lists need nothing else. To send a to-do to an agent, you need the plugin `tenant.hc-chat`, version 0.3.0 or newer.

## Work on the plugin

[Check, try, and install a plugin](../../docs/check-a-plugin.md) has the commands. Three things belong together:

- `hc-chat.ts` repeats the list of agents from `own.ts` of `tenant.hc-chat`. Change both.
- The rules for dates and for the file are those of the Herdr app.
- The entry in the title bar has the ID `tenant.todos.alarm` while a to-do is late, else `tenant.todos.open`. The bar places it by this ID.
