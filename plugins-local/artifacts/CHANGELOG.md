## [Unreleased]

### Added

- The link shows how many pages the owner has not opened yet, as servr's badge, and their rows show "New".
- A page that an owner opens counts as opened in servr too.
- Shift and a click, Shift+Enter or a button opens a stored page beside the coordinator, in place of the other views, when `tenant.hc-window` is there.

### Changed

- The page and its link are named "Artifactr".
- On a wide screen the link opens the page beside a coordinator, when `tenant.hc-window` is there.
- A stored page takes the height of the box that shows it, so it fits beside a terminal.
- A stored HTML page shows at once, without its scripts.
- The scripts of a stored page run only after "Run its scripts".

- Without its scripts, a web link of a stored page opens in a new tab.

### Fixed

- The link in the title bar is no longer marked while the page is hidden beside a terminal.
- The last of many pages that are opened quickly shows, and does not say that too many are being read.
- A stored page without scripts connects to no other computer by itself.

## [0.1.0]

### Added

- First version: the stored pages of artifactr with search, archive and restore, each page in a sandboxed frame or as
  Markdown, and the list of the Walkr sessions that wait.
- The title bar link shows its name in the title bar's ⋯.
