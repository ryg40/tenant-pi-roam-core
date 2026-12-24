## [Unreleased]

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
