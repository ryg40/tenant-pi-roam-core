## [Unreleased]

### Added

- While the chat of a project is open in Coding, a page from the title bar or from "Pages" opens beside it, at half of the screen, and not in its place. With Shift it opens over the chat. "Fold" or `Alt+Shift+F` shows the chat alone again. The text in the box and the scroll place stay, and a reload brings the page back.
- Docsite-Internal (`tenant.docsite`) is in the section "Servr" of the right rail, and its link in the title bar opens it beside the coordinator.
- "Hotkeys" at the bottom of the right rail shows the keys of the window and of the other plugins. With "Edit" you take keys away, add new ones by pressing them, or go back to the defaults. "Save Changes" saves all at once. They are the same keys as under Preferences, "Keyboard shortcuts".
- In Coding, open a project to chat with its coordinator through handoffs, also after **New** or a notice. Show other agents, start one, open a terminal below the chat or resume a session after it ends. Project marks distinguish requests from errors. Only sessions you can resume appear as **Ended**. Dragging past those without a live tab moves the project to the end of the live list. Without roles, as without the kit [tenant-pi](https://github.com/ryg40/tenant-pi-core), the agent in the oldest terminal leads the project, but not one that another terminal started.
- In Pi Roam Core the window is an owner's first page: `/`, the button Home and a new tab open it after the first run. Each other person starts on Home. "Start app" in Preferences names it, and another choice that an owner makes from then on stays. A Pi Roam from before this opens Home as it did.
- In Pi Roam Core the link in the title bar changes: while the window shows, it is a house and leads to Home. On Home the link has its name.
- The head of the panel beside the terminals has a place for a button of the page in it. The pages of servr put "Open in
  the browser" there.
- Only in Pi Roam Core do "Coding" on Home and "Continue" at the end of the first run open the window for an owner. In the full edition they open the coding app. The title bar still opens the window.
- The "+" of the left rail has a menu: "Terminal" starts a shell at once in a new space of that machine, and "Space with an agent…" opens a sheet over the page. Before, it led to the page of `tenant.hc-start`.
- The page without a terminal has the button of the command menu, also on a phone: it leads to the coding app of Pi and to a new session.
- When hc does not run, the page has the button "Start hc", also in the notice above terminals that still show. When hc is not installed, it says how to get it. When hc has no terminal, it has the buttons "Terminal" and "Pi".
- In the core edition, the window starts hc by itself, once in a run of the server, and opens a shell when hc never had a terminal.
- In the core edition the block "Agents" of the left rail is on at first, and Commandr is in the section "Roam" of the right rail. A choice that a person made stays.

### Changed

- The lists of the pages leave out a page that has nothing to show here (page slot `pages-without-entry`).
- On a phone a coordinator opens as a chat, in the window and in the team. After that only you change the view: it stays when the agent ends and when you turn the phone. This browser keeps each view that you chose, at every width. An address of the terminal page still opens the terminal.
- A page at half of the screen, or an artifact beside the coordinator, no longer keeps the terminals under it from the keys. A split to the right, a way to a covered terminal, a swap and "make large" fold the page first and then do what they do in Herdr. One Back leads to the terminal with its page again. Before, a new shell on the right covered the terminal in use, and swap and "make large" did nothing but show a notice.
- `Alt+Shift+F` also opens the page again that was folded last, at the same place and with its text, in the window and beside a chat in Coding. An artifact stays as it was too, until "Close" or another artifact.

### Fixed

- On a phone, the head of a chat in the window and in the team no longer has the button "Open conversations". It opened a list that the window hides, and the page took no more presses until a reload.
- In Coding, an editor that is open in a chat stays open when the last agent of the project ends.
- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.1.0]

### Added

- The window: the spaces, tabs and splits of Herdr with their live terminals and chats, and keys, for owners.
- Menus for a view and for a tab, through `tenant.hc-start`: mark as seen, split right and down, move, rename, new tab, and close.
- A place "Prompts" with its switch in the left rail, for a block of another plugin with texts to copy.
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
- "Edit Pages" at the bottom of the right rail: take pages out of its list, put them back, and move them with a drag or the arrow keys. "Save" writes the order into the config file `tenant.hc-window.json`, so it counts on every device, and "Discard Changes" gives the saved order back. The file keeps its owner, group and mode. A file that is read only, or that Pi refuses, stays as it is.

- A page of the right rail opens in the window at half of the screen, over the second column of terminals, and with Shift over all of them. "Fold" and `Alt+Shift+F` bring the right rail and the terminals back. This counts for each page but the ones with a terminal of their own, also without a coordinator. The left rail stays, a covered terminal gets no key and claims no size, and the text in a page is there when it opens again.
- The left rail, the right rail and a page at half of the screen can be made wider and narrower with a divider, from 12rem to 30rem for a rail. A double click puts the first width back. In a window without the room a wide rail gives way, and its width comes back with the room.
- Each pane marks its terminal's start (`data-hc-created`), remounts its view, and releases the keyboard and pending text when another terminal starts at the same address.
- Spaces of a machine can be reordered in the left rail with the mouse by dragging the space row (the press opens the space at once; vertical drag starts after half the row height) or its grip handle (after 6 px without opening the space; visible on hover, focus, drag, and touch so a finger on the rest of the row still scrolls), or with the up and down arrow keys on the handle. A landing line appears only for a real move, `Escape` (without leaking to a terminal) and window blur cancel the drag, handle focus survives rollback, the new order updates `Alt+1` to `Alt+9` at once, and it writes to `spaces` in `herdr-app` on that machine over its current version (placing label-only spaces moved past, or refusing with a notice).
- Right-rail page counts from the `page-counts` page slot: each active page row with a positive count shows a coloured pill ("99+" above 99) with its spoken label, folded sections show the sum on their heading, the folded right-rail button shows the sum of all active pages, inactive pages count nowhere, and count updates redraw only the affected row, heading, or button.
- Notes in the right rail and terminal menu: pressing "Notes" in the rail opens the active space's local project (`~folder/<path>`), the remote notice (`~remote/<machine>[/<path>]`) for another computer, or the project chooser (`~choose`) for a local space without a usable folder, and follows explicit moves to a space, tab or agent — as well as starting a new tab or split in a live space — whenever the open note does not belong to that space (also after a fallback, Back, or while narrower than 48rem, never when a terminal ends, a machine drops, the fallback timer runs, or focus enters a shown terminal); picks belong to the space that shows for that visit only (entering another space opens its own project and drops earlier picks for it while keeping the left space's picks for Back, and a reload keeps the address as-is until the next move or folded reopen uses the space's project); reopening Notes restores the last open note only when it was picked in this visit (including after Back or Forward) or matches its current project, else the space's current project; local terminal menus offer "Notes" beside "To-do list of its folder".
- Commandr, the coordinator session that directs all others, stands first in the left rail with a star and the name of its machine: the space with the name `commandr`, on any machine. `Alt+1` goes to it, and the other spaces move down by one, also in the menu of the team page. Without such a space a row "Commandr" stays and says "not found". Nothing is written to the shared layout.
- The menu of the spaces on the team page names the machine of each space that is not on this computer, also when the first space is on another machine.
- The Theme of the person (System, Light or Dark) at the bottom of the right rail and of its drawer on a phone, beside "Edit Pages". It is Pi's own setting, the same as under Preferences.
- A right click in a terminal opens a menu with Copy, Paste and the entries of its view, as in Herdr also over a program that uses the mouse.

### Changed

- With the colours of `tenant.torch-light`, the window has the forms of servr: the tabs of a space and of the team as one track with the chosen tab filled, small bold titles in the lines of the views and of a page beside the terminals (strongest in the view that has the keyboard), the tiles of the team as cards, and small quiet lines where nothing is there. The size of the terminals does not change, except on the team page of a phone: its buttons and tabs are 44 px high there, which takes one or two rows.
- The right rail shows its sections, and the lists of "Edit Pages", as cards with a heading and count pills in the fixed-width typeface. The row that is in use has a yellow bar at its start. The two buttons at its bottom have an edge.
- The left rail, the tabs and the terminals keep Pi's own grey in dark mode, also with the dark colours of `tenant.torch-light`.
- The right rail has the dark blue of the title bar's band, in light and dark mode and with each choice of colours, also folded, over the content and as the drawer of a phone.
- The pages of the right rail are split into three folding sections ("Roam", "Servr" and "Other"); empty sections stay hidden in the menu and show in "Edit Pages" for drops and arrow-key moves across the three sections. Saved orders use four lists (`roam`, `servr`, `other`, `inactive`) in `tenant.hc-window.json`; files in the earlier `active`/`inactive` form read with no fault and upgrade on the next save. An older version of the plugin does not read the four lists, shows all pages and refuses a save; the order stays in `tenant.hc-window.json`, so keep the file.
- Memoized the window rails, space rows, tabs, panes and beside panels with client-side structural sharing so a switch or an agent update redraws only the changed parts, never untouched spaces, terminals, chats or hidden beside panels.
- Each terminal or tab switch now commits once in its frame, writes `Recent` to browser storage a moment later, and scrolls to a shown tab only when it is out of view in its strip. It checks this after each change of the layout or of the tab, and when the window becomes narrow or wide.
- Tabs, left-rail spaces and rows, and right-rail team rows switch on primary mouse press without taking focus, while touch and keyboard stay on click. The click at the end of that press does nothing, also when Back came before it.
- The window holds `HcWindow` at the same time as `Me`, draws when both answered (so nothing overwrites what the browser keeps for the person, and a person who is no owner sees the same refusal), and starts the secondary rail holds and plugin blocks when a terminal is no longer connecting, at once when no terminal shows, or after 1.5 seconds at the latest.
- A split, also by a drag, gives the split view and the new one equal parts of the room that the split one had. Beside a closed or ended view, and for a view with a size in pixels, one of them got more before. A split of a view with tabs leaves its tabs together and puts the new view beside or below them, where it became one more tab before. A resize beside a closed view moves the other views less often.
- The six pages of the title bar open from the right rail as each other page there, and no longer beside the coordinator. The links in the title bar still do.
- A tab without a name shows "coordinator" while a coordinator runs in it, in place of its number. The titles of its rename and of its close say it too. The layout does not change.
- The states have the colours of Herdr: done is blue, working a yellow ring that turns, "needs you" red, idle grey. A machine that needs a login is red.
- The divider before the page beside the terminals is easier to find: its line gets thick and blue under the pointer. It takes no press from the end of the terminals any more.
- New and ended terminals and changed layouts show at once, and this computer waits for no other machine. Only the first view of a link to hc, also of a new one after a loss, waits for the layout of each connected machine, for at most 10 seconds. When another machine got the name of one, which the window looks for every 2.5 seconds, the old terminals stay in view by their labels until the new ones come with their own layout. A layout that was read stays when a later answer has none, and a machine that gave none for now is asked again. At rest the page is sent nothing.
- Dragging a divider reads the bounds once at pointer down and moves the handle directly, with no layout reads or renders while moving.

### Removed

- The menu "Pages" of the left rail. The right rail has the pages.
- The button "Arrange as in Herdr", and the arrangement that each page kept for itself: there is one layout now.

### Fixed

- The first mouse drag in an unused split keeps its selection instead of losing it when the pane takes focus.
- Opening "Edit Pages" or scrolling long lists in the rails no longer scrolls the page around the window via hidden screen-reader texts.
- When another computer gets the name of a machine at the moment in which the window changes its layout, that computer's spaces and tabs stay as they are. The keys that close a terminal, split it or open a tab after it act only on the terminal that you see, never on another one that got its address.
