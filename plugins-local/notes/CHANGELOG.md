## [Unreleased]

### Added

- You can read a note as rendered Markdown: choose **Rendered** in the new menu **Show as**. It also shows text that is not saved yet.

### Changed

- With `torch-light`, the page has the forms of servr: a head card, and panels for the note and for the choice of a project. The text of the note keeps its size. Without it, or with Pi's own colours, the page looks as before.

### Fixed

- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.1.0]

### Added

- The Notes page: one persistent `.local/NOTES.md` file per project, shared across Git worktrees, for owners.
- Autosave after 1 second of quiet and on leaving the page, changing the project, or hiding the browser tab, with background saving and title-bar notice when waiting text cannot be saved.
- Live reload on outside edits, conflict prompts ("Load the file" and "Keep mine"), and automatic `.local/.gitignore` creation.
- Route `~choose` to open the project list without jumping to the last opened note.
