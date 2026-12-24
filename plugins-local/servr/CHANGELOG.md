## [Unreleased]

### Changed

- On a wide screen the links in the title bar open the pages beside a coordinator, when `tenant.hc-window` is there. They
  say which page shows.
- The list of Walkr sends the first 25 sessions of each group with the counts, and more at a press.
- The parts of the stage bar in Travelr differ by lightness too, in light and in dark mode.
- The pause between reads grows after failed reads. Walkr's server starts in the state folder of servr.

### Fixed

- A link in the title bar is no longer marked while its page is hidden beside a terminal.
- What the owner typed stays until Walkr holds exactly that text, also when it was typed while an answer was on its way
  or when another answer was there first.
- A page of an option can connect to no other computer: it keeps only the elements of a list, and its links lead nowhere.
- The pages of a closed round load when the round opens, so none of a long session stays empty.
- The page names the cause after an update of servr or at a time limit, and no longer blames the data.
- The link to Walkr shows "?" when no one knows how many sessions wait, also while the page has no connection to Pi.

## [0.1.0]

### Added

- First version: Travelr of servr to read, with a search and an address for each repository and initiative; the sessions
  of Walkr with their archive; and answers to Compare and Feedback sessions through Walkr's own server.
- The number of the sessions that wait, at the link to Walkr in the title bar.
