## [0.1.0]

### Added

- The Agents page: the hc agents of each machine by status, live and read only, for owners.
- A row opens the terminal of its agent, and its chat.
- The title bar link shows its name in the title bar's ⋯.
- While an agent needs you, the title bar link has the id `tenant.hc-agents.alarm`, for `tenant.bar`.
- On macOS, the core of hc is found in hc's state folder.
- A link to the terminal or the chat shows only while that plugin is installed.
- A look at the terminal or the chat of a done agent clears the mark for all windows, also those of Herdr.
- A sound and a system notice when an agent needs you or is done while you look elsewhere. Each has a switch for the browser on the Agents page. At first the sound is on and the notice is off.
- A chat that shows a guess, an old screen, a failed read or no rows counts as no look. A notice or a sound does not come again from a second tab after the first one closed.
- The states have the colours of Herdr: done is blue, working a yellow ring that turns, "needs you" red, idle grey.
- The block "Agents" for the left rail of `tenant.hc-window` (`rail-panel`).
