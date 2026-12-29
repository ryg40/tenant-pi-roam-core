# Title bar

It makes the title bar of Pi Roam the band of servr: dark blue in a browser, with the groups "Live" and "Preview". It also keeps the bar short when many `tenant.*` plugins are installed: the entries that count stay in it, and the others are one press away.

## Where an entry shows

In a browser with a left-to-right language, the entries stand at the left of the window. At the right are the state of the connection, "Pages" and the account. The free room is between them. `entries.ts` decides by the id of the entry. The bar has them in this order:

| Entry | Place |
| --- | --- |
| The mark to Home, or the ☰ of the coding app on a phone | At the start |
| Of a `tenant.*` plugin, with an id that ends in `.alarm` | In the bar, before the others |
| `tenant.hc-window.open`, `tenant.hc-agents.open`, `tenant.owner-tasks.open` | In the bar |
| `tenant.artifacts.open`, `tenant.servr.open-walkr`, `tenant.hc-chat.open` | In the group "Live". On a phone: behind "Pages", first |
| `tenant.configuratr.open`, `tenant.servr.open-travelr`, `tenant.memory.open` | In the group "Preview". On a phone: behind "Pages", after "Live" |
| Of Pi or of another plugin, or without an id | In the bar, after the groups |
| Any other entry of a `tenant.*` plugin | Behind the button "Pages": a sheet on a phone, a popover on a desktop |

A group has only the entries that are there, and a group without entries does not show. The button "Pages" is beside the account and never folds. It is there only while an entry is behind it, so a person who sees no entry sees no button. It is also away on the page of `tenant.hc-window` while the right rail there lists all pages, on a phone too: the page slot `pages-in-rail` of that plugin says so. To change a place, change the lists in `entries.ts`: there is no setting.

## The name of a page

When the bar shows the name of a page, the name stands beside "Pages". After the entries it would jump each time a group folds. On a phone it stands after the entries.

## In the coding app

The coding app shares its top row with the bar. The entries start at the left edge of the window, above the sidebar, and the tabs of a session follow them. No entry covers a tab. While the sidebar is open, the tabs use the room up to "Pages". While it is folded, the name of the session or project stands before "Pages" and takes some of that room. When too little of the row is left for the tabs, Pi shows them below the row.

## When the room ends

The bar's own menu ⋯ takes entries from the end: those of other plugins, then "Preview", then "Live", then the ones before them. A group goes as one piece, with its heading. The alarms go last. ⋯ stands after the entries that are left.

Measured in a browser with a left-to-right language and an open sidebar, with stand-ins for the entries of all `tenant.*` plugins, three alarms (one with the word "Exhausted"), a count on Artifactr and on Walkr, and a short account name:

| Width | Home, or a page | A session (the bar shares the row) |
| --- | --- | --- |
| 1440 px | Both groups | Both groups, then the tabs |
| 1280 px | Both groups | Both groups, then the tabs |
| 1024 px | "Live", and "Preview" behind ⋯ | "Live", and "Preview" behind ⋯, then the tabs |
| 800 px | Both groups behind ⋯ | "Live", and "Preview" behind ⋯. The tabs are below the row |

Both groups fit from about 1,090 px at a page and 1,050 px in a session. The tabs are those of a session with one pane. As the window narrows, they can go below the row and come back, because a group that folds makes room for them.

On a phone of 390 px three alarms fit. At 375 px or less, one or two of them can go behind ⋯, and ⋯ has no mark for that: open it to see them. How many depends on the width and on the other marks in the bar, such as Pi's own "1 plugin changed".

## The look

The colours are those of servr's theme "Torch Light", the same in light and dark mode. The names in a group have no icon. Behind ⋯ and "Pages" they have it, in the page's own colours.

- Elanor has its dark colours only for a whole page. So `web.module.css` gives the bar its own values of the color tokens that the controls in it read. A control that reads another token keeps the page's color for it: add the token there.
- In the coding app the band covers the whole top row: above the sidebar, above a screen, and behind the tabs of an open session. The sidebar starts below the band.
- Tabs that Pi shows below the row have the page's colours.
- The places of the entries and of a page's name use these marks of Pi: `data-title-bar`, `data-top-bar`, `data-title-bar-slot`, `data-title-bar-title`, `--titlebar-area-x` and `--title-row-block-size`. When an update of Pi renames one, the entries, the name or the band can lose their place.
- The rules for the coding app use only its `data-*` attributes: `data-coding-title-row`, `data-coding-sidebar`, `data-coding-splitter`, `data-title-row`, `data-pane-tabs`, `data-top-band`, `data-pane-tab`, `data-pane-divider`, `data-collapsed`, `data-active`, `data-focused`. When an update of Pi renames one, that part of the row gets the page's colours again.
- The band is only in a browser. The macOS and Windows apps, and another program that shows Pi Roam in a frame, draw their own controls over the bar, in colours that fit the page. There the bar keeps the page's colours, and the groups are the same.

## What a plugin does for it

- Give the entry an id: `<TitleBarItem id={plugin.id("open")}>`.
- While the entry has an alarm, give it the id `plugin.id("alarm")`. `tenant.owner-tasks`, `tenant.quota` and `tenant.todos` do so.
- An entry that always stays in the bar can keep its id. While it has an alarm, it sets `data-tenant-bar-urgent` on an element of its content. `tenant.hc-agents` does so.
- Show the name of the entry inside `[data-title-bar-panel]`: the panel of "Pages" and the one of ⋯ both have this mark.
- An entry of a group also shows its name inside `[data-tenant-bar-group]` (`live` or `preview`): its icon does not show in the bar. It gives its count the mark `data-tenant-bar-count`, and its link `aria-current="page"` while its page shows. All of the look is here.
- An alarm with a word is too wide for a phone, where up to four alarms can stand in the bar. Show a short mark in its place inside `[data-tenant-bar-alarm="phone"]`, as `tenant.quota` does. The name that a screen reader says stays.

No plugin needs this one. Without it, the bar of Pi shows all entries.

An entry stays mounted where its plugin declares it. The bar and "Pages" only give it a place, so a sheet that it opened stays open when the entry moves or when "Pages" closes. A press on an entry closes "Pages", except when its button has an `aria-haspopup` for a menu or a list: these need the button. The keyboard focus does not stay on an entry that moves.

## Development

`sh plugins-local/check.sh bar <release folder>` formats, checks and tests it in a copy.
