# Torch Light

Torch Light theme for Pi Roam in light mode: white pages, pale aqua surfaces, dark blue headings, teal actions, and yellow accents. This plugin changes nothing in dark mode: the terminals, the chat and Pi Roam itself look there as before.

The pages of `artifacts`, `configuratr`, `memory` and `servr` got a new layout together with this theme (cards, count pills, filled buttons). That layout is in those plugins, so it also shows in dark mode, in Pi's own dark colours, and without this plugin.

## Tokens (`tokens.css`) and chrome (`chrome.css`)

Both stylesheets scope their rules to one root attribute, `:root[data-torch-light]`. `head-script.ts` (before first paint) and `LightColoursHold` (while the page is open) set `data-torch-light` on `<html>` iff the person's Light colours choice is `Torch` and the effective scheme (Pi's Theme setting or, under System, the device's `prefers-color-scheme`) is light. When the attribute is absent (dark mode or `Pi's own`), neither stylesheet matches, so Elanor's `/tokens.css` and page plugins' `--tenant-*` fallbacks apply directly.

`tokens.css` overrides Elanor's `--semantic-color-*`, `--semantic-shadow-*`, control/card corner radii (`6 px` / `8 px`), control inline padding, and the five `--tenant-*` contract properties (`--tenant-accent`, `--tenant-accent-ink`, `--tenant-heading`, `--tenant-card`, `--tenant-card-shadow`).

`chrome.css` styles Home, the Coding sidebar and mobile drawer, the Preferences modal sidebar, menus, dialogs, fields, tabs, and buttons, targeting only stable `data-*` attributes, semantic HTML elements, and ARIA roles (no generated class names), while leaving surfaces with their own Torch styling (`bar`, `hc-chat`, `hc-window`, `hc-terminal`) untouched.

What a page decides for its own control counts:

- **Fields** get their white interior and edge as tokens, which Elanor's fields draw with. A field that a page draws transparent stays so, and an invalid field keeps its red edge.
- **Buttons** get their height, padding and edge from rules without weight (`:where`), so a page can make a button higher for touch.
- **A listbox** gets no frame, because the popup or dialog around it has one.

## Preference (`Light colours`)

Adds a personal preference `tenant.torch-light.light-colours` under **Appearance** beside **Theme** (`Torch` or `Pi's own`, defaulting to `Torch` while this plugin is on). The choice is remembered in `localStorage` and read by `PageHeadScripts` before the first paint, together with Pi's scheme attribute/remembered Theme and the device scheme, so Light, Dark, System, and `Pi's own` draw cleanly on frame 1 with no flash and follow live changes to Light colours, Theme, and device scheme while the page is open.

A terminal reads the page's colours when `data-color-scheme` is written on `<html>`. After each change of `data-torch-light` the plugin therefore writes that attribute again with its old value, so that an open terminal takes the colours that count now.

Elements without a stable `data-*` attribute or semantic hook are left to the semantic tokens in `tokens.css`:

- Home's `ValueRow` / provider choice row containers (`rows.rows`, `rows.row`, `rows.mark`) and `AppTile` inner status/title wrappers.
- Home's `Caption` swatches and dotted-underline named buttons.
- Elanor `Popover.Popup` surfaces (which do not carry a fixed `role="menu"` or `role="dialog"`): they inherit `--semantic-color-background-canvas`, `--semantic-color-border-edge`, and `--semantic-shadow-popup` from `tokens.css`.
- Elanor `Card` generic containers without a plugin `data-*` attribute.

## Development

`sh plugins-local/check.sh torch-light <release folder>` checks and tests it in a copy.
