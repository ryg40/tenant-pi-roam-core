## [Unreleased]

### Added

- Dark mode has the colours of servr too (Torch Dark): Home, the sidebar, menus, dialogs, fields, tabs, buttons and the pages of the plugins. The chat keeps its own dark colours.
- A personal preference "Dark colours" (`Torch` or `Pi's own`, at first `Torch`) under Appearance, beside "Light colours". Your choice of Light colours stays as it is.
- Text and code have servr's typefaces, in light and dark mode. Terminals keep Pi's, and so does the page with `Pi's own` colours.
- Pages of plugins can have servr's forms: a head card, panels with rows, section headings with a count, state pills and a filter box. A page marks its elements with `data-tenant-*` attributes, and each list of rows with `data-tenant-list` (README, "Page forms"). Long paths, names and states wrap. `hc-start` and `hc-machines` are the first two.

### Changed

- The pages of servr (Artifactr, Walkr, Travelr, Configuratr, Commandr, Memory) are light also on a dark device. They are dark only with the Theme "Dark"; a theme that you picked in Walkr's own menu stays. A load that opens one of them by its own address is light from the first moment.
- In light mode a page has servr's pale ground, with white cards on it. The window with terminals, terminals and the canvas stay white.
- The edge of a secondary button is darker in light mode, so that you can see it on the pale page.

### Fixed

- An open terminal takes the new colours after each change of Light colours, Theme or the device's scheme. It could stay light on a dark page.
- An invalid field keeps its red edge, and an active square on Home its ring.
- Fields that are transparent on purpose stay so: the text tool of the canvas, words on a board card, the paste field of the terminal.
- A button is as high as its page makes it, for example 40 px on a phone.
- A list in a popup has one frame, not two.

## [0.1.0]

### Added

- Torch Light semantic tokens for light mode (`--semantic-color-*`, `--semantic-shadow-*`, `--semantic-dimension-radius-small`, and the five `--tenant-*` contract properties), leaving dark mode unchanged.
- Personal preference "Light colours" (`Torch` or `Pi's own`, defaulting to `Torch`) under Appearance beside Theme, with a `PageHeadScripts` first-paint script and `localStorage` hint so there is no grey flash on load.
- Light-mode styling for Home, the sidebar and open-entry yellow bar, and Pi's menus, dialogs, fields, tabs and buttons via stable `data-*` attributes and ARIA roles.
