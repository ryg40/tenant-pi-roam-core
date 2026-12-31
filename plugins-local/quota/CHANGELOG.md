## [Unreleased]

### Changed

- The core has the plugin built in. The page has an entry, and the rail a block, only when the kit wrote a reading.
- `Quota.rows` is now `whileFollowed` and `Quota.alarm` is derived on the server, so the title bar link reads only
  `worst` and `alarm` instead of receiving all account rows on every page.
- With `torch-light`, the page has the forms of servr: a head card, a panel for each account, rounded meters, and a notice for a stale or failed reading. The words are the same. Without it, or with Pi's own colours, the page looks as before.

## [0.1.0]

### Added

- The Quota page: what is left of each AI subscription on this machine, and a title bar link with the worst state, for
  owners.
- The title bar link shows its name in the title bar's ⋯.
- A window with 10 % or less left says "Very low".
- While a subscription is low or very low, the title bar link has the id `tenant.quota.alarm`, for `tenant.bar`.
- The block "Quota" for the left rail of `tenant.hc-window` (`rail-panel`). In a narrow rail its chips stand below each other, so no number is cut.
