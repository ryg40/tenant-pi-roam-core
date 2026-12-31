# Get notices on a device

Get a notice on this device when a coordinator has a new task, or when an agent of `hc` is blocked or done.

## Before you begin

- Open Pi Roam at a secure address, with `https` or at `localhost`.
- On an iPhone or iPad, add Pi to the home screen, and open it there.
- Use Chrome, Firefox, Safari, or Edge. The plugin sends only to their push services.

## Switch them on

1. Open **Owner tasks**. The switches are under **Notices on this device**, and count for this browser only.
2. Switch on **A new task**, **An agent is blocked**, or **An agent is done**.
3. If the browser asks, allow the notices.
4. To hear of each done agent, and not only of coordinators, switch **Done: only coordinators** off.

The notices stop when you sign out, and when you are no longer an owner. After a new sign-in in the same browser, the switches are off.

A notice shows what happened, how many times, and the name of the space, or "Pi Roam" without a space. It shows no text of a task. It is encrypted for your browser. A press on a notice for a done agent opens the terminal of the agent, or a window that shows this agent already.

## When you get one

| Notice | You get | You do not get one |
| --- | --- | --- |
| A new task | One, which counts all new tasks of a space. Each task counts once, also after a newer report or a restart of the Pi | For a task that the Pi saw before you switched the notice on |
| An agent is blocked | One for all agents of a space that the plugin finds blocked together, and at most one in a minute for each agent | For an agent that was blocked before the plugin started, or before you switched the notice on |
| An agent is done | One for each agent that ended a turn since the plugin last asked `hc` | In the cases below the table |

You get no notice for a done agent in these cases:

- Somebody looked at that turn, in the Herdr app or in Pi Roam with the plugin `tenant.hc-agents`.
- The window with the focus on this device shows the agent. Safari, and each browser on an iPhone or iPad, shows the notice then too, because Apple can otherwise take the permission away.
- The agent works again when the plugin next asks `hc`.
- The turn ended before the plugin started, before the switch was on, or while `hc` or the machine of the agent did not answer.
- Another agent started it, and it has no pane of its own.

The plugin asks `hc` every 10 seconds, so it can miss a shorter state. After a restart of the producer, a task can give a second notice. The system decides whether a notice has a sound.

## When none comes

1. Reload **Owner tasks**, and look at the switches. They are off after a new sign-in, and when the push service ended the subscription of this browser. The log does not show that.
2. Look into the log of the Pi. It has a warning when a push service refused a notice or did not answer. The plugin does not send the notice again.
3. If only the notices for agents are missing while `hc` runs, set `HC_SOCKET` in the service of Pi Roam, or in your shell before you start it by hand. The window of hc has the rule for [where to look for hc](../../hc-window/docs/develop.md#where-it-looks-for-hc).
