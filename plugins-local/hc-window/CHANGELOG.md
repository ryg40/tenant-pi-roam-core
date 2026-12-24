## [0.1.0]

### Added

- The window: the spaces, tabs and splits of Herdr with their live terminals and chats, keys, and one menu of the pages of this fork, for owners.
- Menus for a view and for a tab, through `tenant.hc-start`: mark as seen, split right and down, move, rename, new tab, and close.
- No typed key reaches a terminal while a dialog of a menu is awaited or open.
- No typed key reaches a terminal after a change of a plugin took an open dialog away, until the person chooses a terminal.
- While no terminal has the keyboard, a change of a plugin sends no typed key to one, with or without a dialog before. This includes a change of the shared sheets, and a change while the question before a close is open.
- A return to the window from another page gives the keyboard to the terminal in use again, except when a change of a plugin took a dialog away.
- The title bar link shows its name in the title bar's ⋯.
- On macOS, the core of hc is found in hc's state folder.
- The keys of Herdr that split and close the terminal with the keyboard, also as `Ctrl+B` and a second key. A split starts a shell at once in the folder where the terminal is, and the text typed in the meantime goes to it: all of it in order, or nothing and a notice. The close ends a plain shell at once, and asks for an agent or a running program.
- A split or a close by a key that can do nothing, such as a split in no space, says why, and no terminal has the keyboard after it.
- The keys of Herdr that go to the terminal beside the one in use, swap the two, make one large, and open a new tab with a shell in the same folder. The next key after a move goes to the new terminal only. A swap shows in Herdr too.
- The view made large goes along when the person goes to another terminal of its tab, and a split shows all again, as in Herdr.
- A key pressed just after a change of the terminal in use reaches the old one no more.
- `Ctrl+B` `C` opens a new tab too: a browser tab does not give `Ctrl+Shift+T` to the page.
- A held key does only what its first press did, also when `Shift`, `Alt` or `Ctrl` comes or goes meanwhile.
- Text typed for a terminal that attaches for the first time in its view, such as just after a move from a large tile, reaches it whole and in order, or not at all with a notice. A paste ends the wait and goes nowhere. A terminal that lost its link gets nothing later.
- When a part of what the person typed may be missing after a lost link, no terminal has the keyboard until the person chooses one. This counts too for `Ctrl+B`, and for a move into a terminal without its link.
- Text typed just after a chat turns into a terminal waits for that terminal, as in a new view.
- While text waits for one terminal, a file can be dropped on another one. A held key goes on after a tap of another key.
- A move to a view that shows its chat gives the focus to the message field. When the field comes late and a key or a press came before it, it takes no focus.
- A swap with a terminal that ended or has two panes in the tab is refused, and a change of the layout keeps every member of a block that is not known.
- The menu of a terminal goes to the files and to the to-do list of its folder.
- The menu "Pages" has the page of each installed `tenant.*` plugin.
- The team: a second page with all agents of a space at one time, in a tab for each role, with the coordinators below each other, a button to the handoff of `tenant.hc-roles`, and large tiles. On a phone each tab is a list.
- In the team, no typed key reaches a terminal that the person did not choose, also when the tiles or tabs move, a tab changes or a plugin changes, and when the person goes to the window after the terminal in use ended.
- A terminal that comes late gets no keyboard by itself after a plugin changed while no terminal had it.
- An ended coordinator stays in the team with its new labels until hc removes it.
- A drag, a resize, a stack, a split and a close of a view go into the shared layout of hc, so a reload, a second screen and the Herdr window have them. Before, they counted for one page.
- A new terminal gets its pane in the shared layout, in the tab that its labels name, and an ended one loses it, also when no Herdr window runs.
- A change of the layout that was not saved shows a notice with the reason.
- A tab or space that a Herdr window closes does not come back while its programs still end, for up to 10 minutes.
- A layout in a form that is not known is never written. A change of the person then shows the reason.
- A space and a tab keep their names when their only agent is replaced.
- One answer of hc that does not come takes no name of a space or tab away, no change of the layout loses a floating block, and a file that is dropped on a tile of the team that just moved goes nowhere.
- A resize beside a part that the page does not show, such as an empty column with a floating block, gives the two views the room that the person chose.
- A slow machine holds back no change on another one, and nothing is written on a temporary machine.

### Removed

- The button "Arrange as in Herdr", and the arrangement that each page kept for itself: there is one layout now.
