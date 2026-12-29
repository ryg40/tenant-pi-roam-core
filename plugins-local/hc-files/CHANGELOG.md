## [Unreleased]

### Changed

- With `torch-light`, the page has the forms of servr: a head card with the parts as tabs, the search and the comparison in a filter box, and panels for the terminals, the changed files, the diff, the folder, the file and the timeline. The lists fill the window. A text such as "No changes" is a small line, not a heading, and a warning has a line around it. Without it, or with Pi's own colours, the page looks as before.

### Fixed

- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.2.0]

### Changed

- The timeline comes from the plugin `tenant.hc-chat` and needs no file of the Herdr app. It needs version 0.6.0 of that plugin or newer. Without it the page says so.

### Removed

- The setting `bridge`. Take it out of `tenant.hc-files.json`: the file is not read while it has a setting that is not known.

## [0.1.0]

### Added

- The Files page: for each terminal of hc its folder, the Git changes, its files with a search by name, and a timeline of the prompts, read only, for owners.
- The title bar link shows its name in the title bar's ⋯.
- An address with a folder lists the terminals that work there.
- On macOS, the core of hc is found in hc's state folder.
- A link to the terminal or the chat shows only while that plugin is installed.
- The list of terminals has the title "Files of the terminals": the page of `tenant.hc-terminal` is a list of terminals too.
