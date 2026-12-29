# Owner tasks

The tasks of the coordinators that wait for the owner: the list of Herdr's owner rail and of servr, in Pi Roam. Only an owner of the Pi can read it and answer. An owner opens it with the inbox icon in the title bar, which has the count of the open tasks. The address is `/?app=tenant.owner-tasks.tasks`.

## What it needs

For the tasks: the owner-task producer of tenant-pi. **Only the full edition of tenant-pi has one, its core edition has none.** Without a producer the page has no tasks and says that it has no link. You can still:

- answer a coordinator in its chat (`tenant.hc-chat`) or in its terminal;
- use the notices for a blocked and for a done agent, which need only hc ([Notices](#notices));
- switch the plugin off, when you want neither.

The producer listens on `ws://127.0.0.1:18766/a2ui`, and the plugin uses that address without a setting. For other addresses, write the file `tenant.owner-tasks.json` in the configuration folder of the Pi (`pi-roam paths`):

```json
{
	"producers": [
		{ "url": "ws://127.0.0.1:18766/a2ui" },
		{ "url": "ws://127.0.0.1:18767/a2ui", "machine": "laptop" }
	]
}
```

Only addresses on loopback are possible, because the producer takes no others. A producer on another machine needs a tunnel (`ssh -L`). `machine` is the name that hc has for that machine. A change of the file counts at once. `pi-roam config check` shows the file and its problems.

The links to the chat and to the terminal need the plugins `tenant.hc-chat` and `tenant.hc-terminal`. Without the plugin, there is no link.

## Tasks

- The page groups the coordinators by space, with the count of the open tasks of each space. The coordinator with the oldest task is first, and in each one the oldest task is first.
- The age counts from when this Pi first saw the task. The producer gives no time.
- A newer report with the same question keeps the age. The producer decides whether it is the same question.
- Without a link to a producer, the page shows none of its tasks, says why, and says since when. The plugin tries again after 1 second and then in longer steps, at most each 10 seconds.

## Answers

The plugin writes no receipt and sends nothing to a terminal. Each click goes to the producer as the click of the rail does. The producer checks it, writes the receipt and delivers the answers, so the receipt check of the coordinator stays as it is.

- A choice or an own answer is only kept by the producer. "Send" delivers all kept answers of that coordinator.
- An answer with a risk needs a Confirm. The producer decides which ones.
- A click names the state that the page showed. When the report, the task or the words of the choice changed, the plugin refuses it and sends nothing.
- The producer has no word for "received". A click counts as done only when a drawing within 5 seconds shows its effect on that task. When the task changed first, the plugin says so. When no effect shows, the page says that the result is not known. A typed answer stays in its field until it counts. The plugin never repeats a click.
- "Close without an answer" takes the tasks of that coordinator away in the rail and in servr too.

## Notices

Switches on the page, for this browser on this device: a new task, an agent of hc that becomes blocked, and an agent of hc that is done. All are off at first. "Done" is for coordinators only, until you turn "Done: only coordinators" off. Pi Roam has no notices of its own, so the plugin has its own service worker and its own sender (Web Push).

- A notice has the name of the space and the count, and no other text. Without a space, its title is "Pi Roam". It is encrypted for the browser.
- One task gives one notice, also after a newer report, a lost link or a restart of the Pi. A task that the Pi saw before the switch was turned on gives none.
- After a restart of the producer, the same task can give a second notice, and its age starts again: the producer names its questions anew in each run.
- Rows that the producer folds are not counted in the title bar. Such a row counts as new, with a notice, when it appears.
- An agent that stays blocked gives one notice. The plugin asks hc each 10 seconds, only while a device wants it, and gives at most one notice in a minute for each agent. What is blocked at the start of the plugin gives none.
- A done agent gives one notice for each turn that ended (`turn` of hc). A press on it opens the agent's terminal in `tenant.hc-terminal`, or a window that shows that agent already. It carries the address of the terminal, encrypted, and does not show it.
- No notice comes for a done agent when its label `herdr.seen` says that somebody looked at that turn, when the window with the focus on this device shows that agent, or when it works again at the next look of the plugin. Herdr writes that label, and so does a look in Pi Roam while `tenant.hc-agents` is installed.
- Safari, and each browser on an iPhone or iPad, shows the notice also when the window with the focus shows that agent. Apple takes the permission for all notices away after some pushes that show none.
- What was done before the plugin started or before the switch was on gives none. The same is true for what ended while hc gave no answer or while the machine of the agent was away.
- A coordinator is a terminal with the label `skill.role=coordinator`. Herdr gives no notice for an agent that another one started. This plugin does, when it has a pane of its own: a coordinator after a handoff is such an agent.
- There is no sound of its own. The system can make one for a notice.
- The plugin finds hc as hc does: `HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<HC_SESSION or default>.sock`. Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When no notice for an agent comes, set `HC_SOCKET` for the Pi's server.
- A device gets nothing more when its sign-in ended or its person is no longer an owner.
- After a new sign-in in the same browser, the switches are off again.
- A notice that the push service does not take is not sent again. The log of the Pi has a warning.
- The page must have a secure address (https, or localhost). On an iPhone or iPad, Pi must be on the home screen.
- Only the push services of Chrome, Firefox, Safari and Edge are allowed. The server calls no other address that a page names.

## Where the producer differs from what one expects

- It ends by itself after 10 minutes without a client. The plugin's link keeps it alive while the Pi runs, so a producer with old code stays until somebody restarts it.
- It takes four links at once. The rail, servr and this plugin use one each, and the one of this plugin is permanent.
- An answered row has no name of its question on the wire. The plugin remembers it from when the row was open.
- It starts with the first report of a coordinator, so "No producer takes a link there" is usual after a start of the machine, and stays so with the core edition of tenant-pi. A producer with four links looks the same: it refuses the fifth before the link opens.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it. `npm test` runs the server against `test/stand-in-producer.ts`. Never test an answer against the real producer: it goes to a real coordinator. A second producer with its own port and state folder is safe.
