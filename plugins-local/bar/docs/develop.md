# Work on the bar

For a person who changes the title bar, or who updates Pi below it: the marks of Pi that the bar needs, and the rules for its colors and its room.

`sh plugins-local/check.sh bar <release>` checks and tests the plugin against a local release.

## Marks of Pi

After an update of Pi, check that these are still there:

| Marks | Without one of them |
| --- | --- |
| `data-title-bar`, `data-top-bar`, `data-title-bar-slot`, `data-title-bar-title`, `--titlebar-area-x`, `--title-row-block-size` | The entries, the name of the page, or the band lose their place |
| `data-coding-title-row`, `data-coding-sidebar`, `data-coding-splitter`, `data-title-row`, `data-pane-tabs`, `data-top-band`, `data-pane-tab`, `data-pane-divider`, `data-collapsed`, `data-active`, `data-focused` | A part of the top row of Coding has the colors of the page |

## Colors

Pi has its dark colors only for a whole page. So `web.module.css` gives the bar its own values for the tokens that the controls in it read. If a control reads another token, add it there. What a control opens has the colors of the page.

In Coding, the band covers the whole top row, also behind the tabs. The sidebar starts below it. Tabs that Pi shows below the row have the colors of the page.

## Room

- The name of the page stands beside **Pages**. After the entries, it would jump each time a group goes behind ⋯. On a phone it stands after the entries.
- A group goes behind ⋯ as one piece, **Preview** before **Live**.
- With sample entries, three alarms, a short account name, an open sidebar, and one pane, both groups fitted from about 1,090 px on a page, and from 1,050 px in a session. On a phone, the alarms fitted at 390 px, but not always at 375 px.
- The rules place the entries for a language that is written from left to right.
