## [0.1.0]

### Added

- The short title bar: alarms first, three entries that stay, the groups "Live" and "Preview", and the other tenant plugins behind "Pages". On a phone the groups are the first ones there.
- The band: in a browser the bar has the dark blue look of servr, in light and dark mode. In the macOS and Windows apps, and in the frame of another program, it keeps the page's colours.
- No button "Pages" while the right rail of `tenant.hc-window` lists all pages.

### Changed

- The band goes over the whole width in the coding app too: above the sidebar, above a screen and behind the tabs of a session. "New" and the sidebar's list start below it.
- A route switch skips title bar layout reads and ResizeObserver rebuilds when the bar's entries do not change.
- An entry that stays in the bar moves to the alarms while it marks itself with `data-tenant-bar-urgent`, without remounting its item.
