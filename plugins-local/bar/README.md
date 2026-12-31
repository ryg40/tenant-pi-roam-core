# Title bar

The title bar of Pi Roam in the look of servr: a dark blue band with the groups **Live** and **Preview**. This page says where each entry stands. [Put your entry in the bar](docs/for-plugins.md) is for the author of a plugin.

Without this plugin, the bar of Pi shows all entries.

## Find an entry

The entries start at the left, in this order. **Pages** and the account are at the right.

| Entry | Place |
| --- | --- |
| Home, or the menu ☰ of Coding on a phone | First |
| An entry of a `tenant.*` plugin with an alarm, such as a quota that is low | Next |
| The agents, the window of `hc`, and the owner tasks | Before the groups |
| Artifactr, Walkr, and Commandr | In **Live** |
| Configuratr, Travelr, and Memory | In **Preview** |
| An entry of Pi or of another plugin | After the groups |
| Each other entry of a `tenant.*` plugin | Behind **Pages** |

- You see only the entries that this Pi has for you.
- **On a phone,** both groups are behind **Pages**.
- **In the window of `hc`,** the right rail replaces **Pages**, also while it is folded. On a phone, the button **Team and pages** opens it. It leaves out [the inactive pages](../hc-window/docs/change-the-window.md#change-the-list-of-the-pages).
- **When the room ends,** entries go behind ⋯, from the end of the bar. An alarm goes last, and ⋯ has no mark for it. So open ⋯ when you look for one.

There is no setting for the places. To change them, change the lists in `entries.ts`.

## Where the band shows

The band has the same colors in light and dark mode, and only in a browser. In the apps for macOS and Windows, and in a frame of another program, the bar keeps the colors of the page.

## Work on the bar

[Work on the bar](docs/develop.md) has the marks of Pi that the bar needs.
