# Changelog

## [Unreleased]

### Changed

- With `torch-light`, the page and its sheets have the forms of servr: a head card, panels with rows, and boxed fields. "1 at work" is a state pill, with the same words. Without it, or with Pi's own colours, the colours and forms stay as before.
- "New worktree" stands in the head of the project, beside "All projects", and the path of the project under its name.

### Fixed

- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.1.0]

- The Git worktrees of a project with their state, a new worktree, and the removal of a clean one that nobody uses.
- On macOS, the core of hc is found in hc's state folder.
- A new session opens by itself only while the sheet of its worktree is open.
