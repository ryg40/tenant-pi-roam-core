# Sound and notices

An open page of Pi Roam can play a sound and show a system notice when an agent begins to need you or is done.

## Switch them on

1. Open Pi Roam at a secure address, with https or on `localhost`. Without one, there is neither a sound nor a notice.
2. Open **Agents**, and go to **Sound and notices in this browser** at the end of the page.
3. Turn on **Sound**, **System notice**, or both. At first, only the sound is on.
4. For the notice, allow notices when the browser asks.

The switches count for all tabs of this browser. Another browser or device has its own.

After you open or reload a page, press a key or click in it once. Before that, the browser lets the page make no sound. The notice comes without a click.

Chrome on Android shows no notice from an open page. There, use the sound or the push.

If you press a notice in the window of hc, or in Coding with the plugin `tenant.hc-window`, the agent opens there. On another page, the notice opens the terminal. Without the plugin `tenant.hc-terminal` it opens the chat, and without `tenant.hc-chat` too it opens **Agents**.

## On a phone, or while no page is open

A closed page gives no sound and no notice, also not later. Use the push of the plugin [`tenant.owner-tasks`](../../owner-tasks/README.md) for these cases. If both are on in one browser, you get two notices for one event.

## When it stays quiet

An agent must first stay in its new state for 3 seconds.

These agents never make a sound or show a notice:

- an agent in no space
- an agent that another agent started, or that works on a task of a coordinator. A coordinator in a space is not quiet, because nobody else waits for it after a handoff

There is also nothing in these cases:

- You [look at the agent](../README.md#a-look-clears-done) in any tab of this browser. If you look only in Herdr or on another device, you still hear that an agent needs you.
- The state was there before you opened the page, or before the link to `hc`, to the machine, or to the Pi came back.
- The page got the news more than 60 seconds late, for example because the browser froze the tab. This compares two clocks: if the clock of your device is more than a minute ahead of the Pi, you hear nothing at all.

An agent gives one notice for a turn. A second one for the same turn comes only if the agent needs you after it was done, or if the link to `hc` was lost between the two.

While the Herdr app runs too, both can make a sound.
