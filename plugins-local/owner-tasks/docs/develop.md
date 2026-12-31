# Work on the plugin

This page says how you test the plugin, and what is special about the owner-task producer.

## Check and test it

Warning: Never test an answer with the real producer. It goes to a real coordinator. Use a second producer with its own port and its own state folder.

[Check, try, and install a plugin](../../../docs/check-a-plugin.md) has the commands. `npm test` runs the server against `test/stand-in-producer.ts`.

## The producer

The plugin sends each click to the producer, as the rail of the Herdr app does. The producer checks it, decides which answers need **Confirm**, writes the receipt, and delivers the answers.

- **No word for "received".** A click counts as done only when a drawing within 5 seconds shows its effect. Each click names the state that the page showed, and the plugin refuses it if the task changed since then.
- **An end after 10 minutes without a client.** The link of this plugin keeps the producer alive while the Pi runs. So a producer with old code stays until somebody restarts it.
- **Four links at once.** The rail, servr, and this plugin use one each.
- **New names of the questions in each run.** After a restart, the age of a task starts again.
- **No name of the question in an answered row.** The plugin remembers it from when the row was open.
- **Folded rows.** The count in the title bar leaves them out. Such a row counts as a new task when it appears.

## The notices

Pi Roam sends no notices itself, so the plugin has its own service worker and its own sender for Web Push. A coordinator is a terminal with the label `skill.role=coordinator`. The label `herdr.seen` has the last turn that somebody looked at.
