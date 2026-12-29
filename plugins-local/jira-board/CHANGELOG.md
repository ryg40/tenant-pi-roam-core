## [Unreleased]

### Changed

- Without a configuration file, the page starts at the first step and names the demo, which needs no Jira.

### Fixed

- The page has the pale ground of Torch Light also when it is not available and when the list of boards cannot be read.
- When a variable of the server is missing, the setup page shows only that variable and what to do with it, not the steps and a new file to copy.
- The demo says that it contacts no Jira, not that nothing leaves the computer.
- With Torch colours in light mode, the marks on white cards show again: the count of a ticket's tab, its status and labels, the points on a card, the bar of the sprint and the count of more people. They have the pale surface colour.

## [0.1.0]

### Added

- The page "Jira board" for owners: the columns, cards, limits and the sprint of a board in Jira Cloud or Data Center, and a demo without Jira.
- Moving cards by hand, by keyboard, by a menu and by touch, with the reason on a card that Jira does not take.
- A layout for a phone, one column at a time.
- Search, filters and lanes by epic or person.
- The ticket beside the board: fields to change in place, comments, history, subtasks and links.
- New tickets, which go into the shown sprint, and one private session for a ticket.

### Fixed

- Beside the terminals of `tenant.hc-window`, `c` opens the dialog and a new session opens by itself only while the board shows and is what you used last.
- Jira gets what the person saw and meant, one time, by a clear press: a move carries the status that the card had when it was taken, a release outside of the columns moves nothing, and nothing waits for a lost connection. A text that was typed stays until Jira has it, also beside a change by somebody else.
- An incomplete date does not take a due day away. All tabs of a browser have one draft and send it one time. A new ticket goes only into the sprint that the page showed, and a move only into the column that it showed. The board keeps a pause of Jira that gets longer.
