## [Unreleased]

### Changed

- A notice clicked while the tab shows Coding opens the agent’s chat there when the hc screen is installed.
- `HcAgents` (`agents`) is now version 3 with `overview` marked `whileFollowed`, so pages that only hold the title bar
  count, unread marks, or call events do not receive the full agent list or its live updates.
- With `torch-light`, the Agents page has the forms of servr: a head card, a panel for Commandr and for each group, count
  pills, and small notices for machines that are away. "Needs you" stands out with a yellow pill and a yellow bar.

### Fixed

- The notice of a machine that is away shows its icon. Before, the place for it was empty.
- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.
- The block "Agents" and the page find hc again after at most 2 seconds, not 10.
- A chat or a terminal under a page that covers it in Coding no longer counts as seen: its sound, its notice and its mark "done" stay.

## [0.1.0]

### Added

- The Agents page: the hc agents of each machine by status, live and read only, for owners.
- A row opens the terminal of its agent, and its chat.
- The title bar link shows its name in the title bar's ⋯.
- While an agent needs you, the title bar link is marked as an alarm for `tenant.bar`.
- On macOS, the core of hc is found in hc's state folder.
- A link to the terminal or the chat shows only while that plugin is installed.
- A look at the terminal or the chat of a done agent clears the mark for all windows, also those of Herdr.
- A sound and a system notice when an agent needs you or is done while you look elsewhere. Each has a switch for the browser on the Agents page. At first the sound is on and the notice is off.
- A chat that shows a guess, an old screen, a failed read or no rows counts as no look. A notice or a sound does not come again from a second tab after the first one closed.
- The states have the colours of Herdr: done is blue, working a yellow ring that turns, "needs you" red, idle grey.
- The block "Agents" for the left rail of `tenant.hc-window` (`rail-panel`).
- Commandr, the coordinator session that directs all others, stands at the top of the Agents page, also while it is idle. Without one, the page says so.

### Changed

- The contracts `agents` and `followed` have version 2: each agent says whether it is Commandr. A plugin with a copy of version 1 gets no agents until it is updated too.
- Memoized the Agents rail panel with per-agent structural sharing so an update to one agent redraws only its row and group, and switched rows on primary mouse press without stealing focus (keeping touch and keyboard on click).
- The title bar link keeps the id `tenant.hc-agents.open` and marks urgency with `data-tenant-bar-urgent` while an agent needs you.
- The look for unread agents watches focus, visibility, mutations and viewport instead of polling layout every 500 ms.
- A terminal or chat that a scroll container cuts off completely counts as no look, and it holds back no sound or notice.
- The retry of a look that did not get to hc ends when you go away. So "Mark unread" from another window holds.
- A mouse press on an agent ends when the browser window loses the focus. So a later key goes to the row that you chose.
