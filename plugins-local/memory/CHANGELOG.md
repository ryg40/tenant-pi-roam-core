## [Unreleased]

### Added

- The page has the button "Open in the browser": it opens Memory, or the same search, on servr's own address. It needs
  `publicOrigin` with an https address in servr's configuration; without one there is no button.

### Changed

- The page is light also on a dark device, as in servr. It is dark only with the Theme "Dark".
- On a wide screen the link in the title bar opens the page beside a coordinator, when `tenant.hc-window` is there. It
  says when the page shows.

- With the plugin `tenant.torch-light` and its Torch colours, the page and the panel beside a session have servr's forms: a head card, filter
  boxes, "Meaning" and "Text" as a segmented switch, and memories as rows of a panel.
- The text of a memory has the typeface of the page, no longer Pi's serif one.

### Fixed

- The link in the title bar is no longer marked while the page is hidden beside a terminal.

## [0.1.0]

### Added

- First version, read only: the memories of OpenViking by project and kind with the newest first, a page for each one,
  search by meaning and by text, the state of the server, and a panel beside a session.
- The title bar link shows its name in the title bar's ⋯.
