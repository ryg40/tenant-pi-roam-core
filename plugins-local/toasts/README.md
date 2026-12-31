# Toasts

Toasts are the short notices of other plugins at the top right of each page of Pi Roam. You can close them, or turn them off for this Pi. [Send a toast](docs/send.md) is for the author of a plugin.

## Close or open a toast

- **Close.** Press **Close**, or swipe the toast to the right. With the focus in the toast, press Escape.
- **Open.** The button leads to the page that the toast is about. Not each toast has one.
- **Use the keyboard.** Press Tab to reach the buttons. A toast never takes the focus by itself.

## How long a toast stays

| Kind | Stays |
| --- | --- |
| **New** | 12 seconds |
| **Done** | 6 seconds |
| **Failed** | Until you close it |

The time stops while the mouse or the focus is on the toasts, while you swipe one, and while the browser tab is hidden. On Windows, the sleep of the computer can count as time.

At most three toasts show, and the others wait. A failure goes first, and can send another toast back into the line. A new or done toast that waited 60 seconds goes away.

Warning: A reload of the page removes all toasts, also failures that you did not read.

## Get fewer toasts

The plugins decide what they send. Pi Roam has no setting for one sender or for one person.

You can turn the plugin off. Then nobody on this Pi sees a toast, also not one about a failure. If you start Pi Roam with `--pi` or `--dir`, add the same option to both commands:

```sh
pi-roam plugin off tenant.toasts
```

`pi-roam plugin on tenant.toasts` turns it on again.
