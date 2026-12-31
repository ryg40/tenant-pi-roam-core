# Owner tasks

This page shows the questions of your coordinators that wait for you, and sends your answers back. It can also send a notice to your device. A coordinator is an agent that leads a space and gives work to other agents. Only the owners of the Pi can read the tasks and answer.

| You want to | Read |
| --- | --- |
| Read a task, answer it, or know why a click did not count | [Answer a task](docs/answer.md) |
| Get a notice for a new task or an agent, or know why none came | [Get notices on a device](docs/notices.md) |
| Change the plugin or test it | [Work on the plugin](docs/develop.md) |

## Open it

Press the inbox icon in the title bar, which shows the number of open tasks. The address is `/?app=tenant.owner-tasks.tasks`.

## What it needs

- **For the tasks:** the owner-task producer, a program that collects them. Only the full edition of the kit tenant-pi has it. Without it, answer a coordinator in its chat or its terminal.
- **For the notices about agents:** only `hc`.
- **For the links to a chat and a terminal:** the plugins `tenant.hc-chat` and `tenant.hc-terminal`.

## Name other producers

Without a file, the plugin uses the producer of this computer at `ws://127.0.0.1:18766/a2ui`. For others, write `tenant.owner-tasks.json` into the configuration folder. If you start Pi Roam with `--pi` or `--dir`, add that option to each `pi-roam` command on this page. The line `config` of `pi-roam paths` names the folder.

```json
{
	"producers": [
		{ "url": "ws://127.0.0.1:18766/a2ui" },
		{ "url": "ws://127.0.0.1:18767/a2ui", "machine": "laptop" }
	]
}
```

- `url` must begin with `ws://` and `127.0.0.1`, `localhost`, or `[::1]`, and have a port and a path. For a producer on another machine, open a tunnel with `ssh -L`.
- `machine` is the name that `hc` has for the other machine. Two producers cannot have the same one, and only one can be without it.

A change of the file counts at once. `pi-roam config check` shows its mistakes.
