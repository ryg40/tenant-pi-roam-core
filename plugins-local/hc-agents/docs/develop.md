# Work on the plugin

This page says how the list comes from `hc`, what you must change together, and where `hc` can surprise you.

[Check, try, and install a plugin](../../../docs/check-a-plugin.md) has the commands.

## How the list is made

The plugin opens the Unix socket of the local core itself, because `hc connect` and `hc server status` can start a core. `follow.ts` subscribes to the events. It also calls `machine.list` every 2.5 seconds, because no event tells that a machine went away.

`calls.ts` decides on the server what is news, so all windows agree.

After a machine comes back, its agents stay out of the list until a new snapshot: the core sends `missed`, or the plugin asks for one.

In `tell.ts`, the tab that gets a Web Lock for the turn makes the sound. A tab that shows the agent takes the lock first and is silent. A lock ends with its tab, so the tab also tells the others on a `BroadcastChannel`.

## Which agent is Commandr

`commandr.ts` takes an agent with the label `skill.role=coordinator` that is in a space (the label `herdr.space`). The name of the space must be `commandr`. Capital letters, spaces around the name, and an emoji at its start do not count.

The name is the part of the label `where` before the last ` / `. Without a ` / ` in that label, it is the last part of the folder where the terminal started. The window decides for a space, also by a name in the layout. So [its Commandr](../../hc-window/docs/reference.md#which-space-is-commandr) can be another one.

## Change these together

- **The marks of a look.** `looks.tsx` finds the pages of other plugins by these marks. A page that loses its mark clears nothing.

	| Page | Mark |
	| --- | --- |
	| Terminal | `data-hc-terminal="<address>"` with `data-hc-terminal-state="live"` |
	| Chat | `data-hc-thread="<address>"`, and in it an element with `data-hc-current` |

- **The block in the window.** `tenant.hc-window` has a copy of the declaration of the component `rail-panel`. Its one property is `onUse(address)`, which the block calls when a person presses an agent.
- **The rule for a name.** The window normalizes the name of a space as `commandr.ts` does.

## What can surprise you in hc 0.1.24

- On a plain connection, the core answers no call after `events.subscribe`. In the framed form it does. There, an answer is one frame without a line end. The events are lines, and one line can go over several frames.
- A core can name the machine of a parent by its ID or host name, while addresses have the name of the machine. The plugin translates it.
- The snapshot of `events.subscribe` also has the terminals that ended.
- Most `status` events of `hc` 0.1.22 or older have no `status_ms`, also those of another machine. If the status word changed, the plugin then takes the time at which it received the event. If the record of a terminal has no time, the page shows none.
- If the core crashes while a terminal still runs, `hc` tries to start a new core after some seconds.
