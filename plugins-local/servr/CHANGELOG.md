## [Unreleased]

### Changed

- The list of Walkr sends the first 25 sessions of each group with the counts, and more at a press.
- The pause between reads grows after failed reads. Walkr's server starts in the state folder of servr.

### Fixed

- What the owner typed stays until Walkr holds exactly that text, also when it was typed while an answer was on its way
  or when another answer was there first.
- A page of an option can connect to no other computer: it keeps only the elements of a list, and its links lead nowhere.
- The pages of a closed round load when the round opens, so none of a long session stays empty.
- The page names the cause after an update of servr or at a time limit, and no longer blames the data.
- The link to Walkr shows "?" when no one knows how many sessions wait.

## [0.1.0]

### Added

- First version: Travelr of servr to read, with a search and an address for each repository and initiative; the sessions
  of Walkr with their archive; and answers to Compare and Feedback sessions through Walkr's own server.
- The number of the sessions that wait, at the link to Walkr in the title bar.
