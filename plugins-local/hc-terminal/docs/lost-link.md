# When the link is lost

This page says what you do after a lost link, and what can still run.

While a link is lost, the page says which one, and dims the screen. It drops each key until a new link shows a fresh screen.

## Go on after a lost link

Warning: What you typed in the last seconds before the loss can still run when the link is back, also hours later.

These steps are also for a paste or an upload that failed.

1. Wait until the screen is no longer dim. The page and Pi connect again by themselves.
2. If a notice says that your text may not have arrived, look at the output and the input line. Do so too after a reload or in another window, where an earlier notice does not show. The text can be missing, stand there in part, or have run already.
3. Press in the terminal. A notice goes away.
4. Correct the line, then type on. Before you send a command again, make sure that it did not run.

## Why the terminal waits for you

A lost link can take the start of a line. The rest with Enter would then run as another command. So the terminal takes no input until you choose it, also when the link is back. A press does so, and so does each other way that gives it the keyboard, such as `Tab`.

| What happened | Why |
| --- | --- |
| You typed, pasted, or dropped something while the link was lost or the terminal was still connecting | It went nowhere |
| The link was lost at most 8.5 seconds after you typed | The text can have been on its way |
| The link was lost later, but Pi has no proof that your input arrived | The way to `hc` can stand still while output still comes |
| The server dropped your input | It came too late, as a part of a large paste on a slow link can, or it was for an older link |
| A file or a read of the clipboard failed, or you canceled it. Or it was on its way when the link was lost, or when you hid the tab or went to another terminal | Its text does not come, or not all of it |
| You left the tab shortly after you typed, and Pi did not confirm the input within 3 seconds | The text can have been on its way. For a terminal of another machine, this also happens while it prints more than the page can draw |

A lost move or press of the mouse stops nothing. Only a reload of the page or a change of this plugin ends the wait without you.

## What can still run

- **Text on its way from the page to Pi.** Pi drops it when it is older than 3 seconds, or when you typed it on the screen of an older link. Then the terminal waits for you.
- **Text on its way from Pi to the program.** `hc` holds it without a limit of time, and takes nothing back. It runs when the connection moves again, for example when a laptop wakes up.

## How soon the page notices

| Link | At the latest after |
| --- | --- |
| Page to Pi | 3 seconds |
| Pi to `hc` | 1.5 seconds |
| `hc` to another machine | 1.5 seconds |

A page that slept for more than 3 seconds counts its link as lost from the last sign of life before the sleep.

`hc` can have its line to a machine back within milliseconds, but what you typed in between is gone. So its notice `[line to laptop lost; reconnecting...]` counts as a lost link too.

## What the page does not see

- The way to Pi alone stands still while its answers still come. More than 8.5 seconds after you typed, the connection ends or you hide the tab.
- The notice of `hc` shows in a terminal of less than 11 columns, or comes in two pieces.

An `hc` that runs inside a terminal of another machine can show its own notice there. The page then counts its link as lost, although nothing is missing.
