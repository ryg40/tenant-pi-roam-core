## [Unreleased]

### Changed

- With `torch-light`, the page has the forms of servr: a head card, and a panel for each coordinator with its tasks as rows. Without it, or with Pi's own colours, the forms stay as before.
- The heading of each space has the count of its open tasks.

### Fixed

- A device keeps its notices also after the person signed out in another browser.
- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.1.0]

### Added

- The Owner tasks page: the open tasks of each coordinator by space, with their answers, for owners.
- Notices for a new task and for a blocked agent, off until the owner turns them on for a device.
- A notice for a done agent, for coordinators only or for all agents. A press on it opens the agent.
- The title bar link shows its name in the title bar's ⋯.
- While a task is open, the title bar link has the id `tenant.owner-tasks.alarm`, for `tenant.bar`.
- On macOS, the core of hc is found in hc's state folder.
- A notice also finds the open window of `tenant.hc-window` while an artifact is beside the coordinator.
- The same while a page from the right rail is beside the agent. Under a page over all terminals the agent does not show, so its notice comes.
- A link to the terminal or the chat shows only while that plugin is installed.
- What you type while an own answer is on its way stays in its field.
