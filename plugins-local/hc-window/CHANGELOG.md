## [0.1.0]

### Added

- The window: the spaces, tabs and splits of Herdr with their live terminals and chats, and keys, for owners.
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
- A page beside the coordinator: Artifactr, Walkr, Commandr, Configuratr, Travelr or Memory in a panel on the right of the terminals, named in the address of the window (`~beside`). It can be resized and closed, it stays through a handoff, while the window is narrow, while the link to hc is lost and when the last terminal ends, and text typed in it reaches no terminal, also when the field or the button that had the focus goes away.
- A terminal fills its view: the head of its own page and the padding around it are gone, so it has two more rows at 1440 x 900. The tooltip of the title in the line of the view has the address.
- The title in the line of a view gets the room that the buttons leave. The ⋯ with only "Close" is gone there.
- "+" after the tabs opens the form for a new tab, and a double click on a tab the form for its name.
- The list of all chats (`~list` of `tenant.hc-chat`) is a page, and no terminal is looked for under this name.
- The link of the page beside the coordinator is marked in the title bar only while the panel shows.
- The rail as in Herdr: a search and a fold, "Overview" with the number of the agents that need the person, the spaces below their machines with a tile, the unusual branch, the commits ahead and behind, the count of the terminals and the state, and "+" for a new space on each machine. A press on the count shows the terminals and shells.
- The rail has a place for the role models, "Set", "Start" and the tokens of `tenant.hc-roles`, and for the blocks of `tenant.quota`, `tenant.hc-machines` and `tenant.hc-agents`, with a switch for each block.
- The rail stays hidden after a reload, and the switches and folds stay as the person left them.
- A chat in a view has one line above it, as a terminal has. On a phone it keeps its head.
- A right rail that folds, with the team of the chosen space by role and all pages of this fork. It takes the place of the link "Team" in the head. Without room, and while an artifact is open, it opens over the content. On a phone it is a drawer.
- An artifact beside the coordinator (`~artifact` in the address): a stored page has the place of all other views of the tab, on this page only. The views stay mounted, and nothing is written to the shared layout.
- No key reaches a terminal after a part outside of the terminals went away with the focus: a rail that folds, the row of an agent that ended, a tab, the button that closed a view or the page beside, a block of another plugin. After a fold with its own button the focus is at the button that brings the rail back.
- After a question that a key opened in a terminal, the next key goes to that terminal again, and not to a button that had the focus before.
- A stored page beside the coordinator gets the keyboard by a press in it or by `Tab`, also when it was opened from the list.
- A press inside an artifact folds a right rail that is open over it. A `Tab` into the artifact does not.
- A folder that does not answer hides the Git facts of no other space. Its machine is read again only after 5 minutes, and until then a space that went to another folder shows no old facts. A machine that is silent one time is asked again after 30 seconds.
- A press or `Enter` on the tab that shows already gives the keyboard to its terminal.
- After a dialog, a menu or a message field that goes by itself while the person types, the rest of the text reaches no terminal: keys go nowhere until a press in a terminal or one second without a key, and after a change of a plugin until the person chooses a terminal.
- After a script in a page beside the coordinator took the focus, the next key goes to the terminal that had the keyboard, also when that page was opened after the window.
- A dialog that a long press closes counts as closed by the person.
- A link with a malformed address in a view or in the page beside stays a link of the browser.

### Changed

- The states have the colours of Herdr: done is blue, working a yellow ring that turns, "needs you" red, idle grey. A machine that needs a login is red.

### Removed

- The menu "Pages" of the left rail. The right rail has the pages.
- The button "Arrange as in Herdr", and the arrangement that each page kept for itself: there is one layout now.
