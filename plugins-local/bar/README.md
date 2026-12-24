# Title bar

It keeps the title bar of Pi Roam short when many `tenant.*` plugins are installed. The entries that count stay in the bar, and the others are one press away.

## Where an entry shows

`entries.ts` decides by the id of the entry:

| Entry | Place |
| --- | --- |
| Of a `tenant.*` plugin, with an id that ends in `.alarm` | In the bar, before the others |
| `tenant.hc-window.open`, `tenant.hc-chat.open`, `tenant.hc-agents.open`, `tenant.owner-tasks.open` | In the bar |
| Any other entry of a `tenant.*` plugin | Behind the button "Pages": a sheet on a phone, a popover on a desktop |
| Of Pi or of another plugin, or without an id | In the bar, as before |

The mark to Home, or the ☰ of the coding app, stays at the start of the bar. The button is beside the account and never folds. It is there only while an entry is behind it, so a person who sees no entry sees no button. To change what stays, change the list in `entries.ts`: there is no setting.

When the bar is too narrow, its own menu ⋯ takes the last entries. The alarms go there last. On a phone of 390 px three alarms fit. At 375 px or less, one or two of them can go behind ⋯, and ⋯ has no mark for that: open it to see them. How many depends on the width and on the other marks in the bar, such as Pi's own "1 plugin changed".

## What a plugin does for it

- Give the entry an id: `<TitleBarItem id={plugin.id("open")}>`.
- While the entry has an alarm, give it the id `plugin.id("alarm")`. `tenant.hc-agents`, `tenant.owner-tasks`, `tenant.quota` and `tenant.todos` do so.
- Show the name of the entry inside `[data-title-bar-panel]`: the panel of "Pages" and the one of ⋯ both have this mark.
- An alarm with a word is too wide for a phone, where up to four alarms can stand in the bar. Show a short mark in its place inside `[data-tenant-bar-alarm="phone"]`, as `tenant.quota` does. The name that a screen reader says stays.

No plugin needs this one. Without it, the bar of Pi shows all entries.

An entry stays mounted where its plugin declares it. The bar and "Pages" only give it a place, so a sheet that it opened stays open when the entry moves or when "Pages" closes. A press on an entry closes "Pages", except when its button has an `aria-haspopup` for a menu or a list: these need the button. The keyboard focus does not stay on an entry that moves.

## Development

`sh plugins-local/check.sh bar <release folder>` formats, checks and tests it in a copy.
