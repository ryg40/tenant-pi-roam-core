# Window of hc

The spaces, tabs and splits of Herdr in one page of Pi Roam, with the live terminals and chats in them. It is a page to work in all day in place of the Herdr window. Only an owner of the Pi gets it. An owner opens it with the columns icon in the title bar.

This plugin writes **only the layout** to hc ("The shared layout"), and no key and no label. To close a view ends no terminal. What the person types goes through the page of `tenant.hc-terminal`, and what a menu changes goes through `tenant.hc-start`.

## Address

`/-/t7?app=tenant.hc-window.window`, on another machine `/-/laptop/t7?app=tenant.hc-window.window`. The address names the terminal in use; its tab and space show with it. Without a terminal, or with one that is not live, the page takes one of the same tab, the same space, or the one used last. `windowPath` in `hold.ts` makes the address.

## What it shows

- **Rail:** the spaces in the order of Herdr, with their agents and states. A space that is not in use shows its agents only, or its shells when it has no agent. Terminals that are in no space stand under "In no space". The button "2 need you" goes to the next one.
- **Tabs and splits** of the space, as Herdr has them. Views can be dragged, resized, stacked, split and closed here, for every screen (see "The shared layout").
- **Terminal or chat:** each view is the page of `tenant.hc-terminal` or of `tenant.hc-chat`. Without the chat plugin there is no switch; without the terminal plugin the view says so.
- **Pages:** one menu of the pages of all installed `tenant.*` plugins, in the order of the menu of `tenant.bar`. The window itself is not in it, nor the team and the start page, which have their own links. "New" shows when `tenant.hc-start` is there.
- **Phone:** one view, and the rail in a drawer. Nothing there changes the layout.
- **Lost link:** the views stay where they are, with a notice, and no state shows as current. A core that is there but does not answer counts as lost after about 12 seconds.

## The team

The second page: all agents of one space at one time, in a tab for each role. "Team" in the head of the window opens it at the tab of the terminal in use, "Window" goes back, and `Alt+Shift+T` does both. Its address names the space and the tab: `/-/<space>/workers?app=tenant.hc-window.team`, with `coordinator`, `scouts`, `workers`, `reviewers` or `other` at the end. The menu in the head chooses another space.

| Tab | The label `skill.role` |
| --- | --- |
| Coordinator | `coordinator`, `retired-coordinator` |
| Scouts and researchers | `scout`, `researcher` |
| Workers | `worker` |
| Reviewers | `reviewer` |
| Other | another one or none, also a shell; the tab shows only while it has a terminal |

Each tab has the number of its live terminals and the mark of the most urgent state among them. "2 need you" goes to the next one, also in another tab. Only the tab that shows holds attached terminals.

- **Coordinator:** below each other in the order of their starts, so the new one of a handoff is below the old one. The active one is open and has the most room. It is the newest one with the role that runs an agent, as in Herdr. The others are one line each, and a press opens them. A coordinator that the person types in stays open when a new one starts, until it ends or the person folds it. The last three that ended show as long as hc lists them, with the labels that they have now; hc has no screen of them any more.
- **Who followed whom:** hc names the terminal that started another one. When both are coordinators, the lines say "Started by". They say "Took over from" and "Handed over to" only when the older one has the role `retired-coordinator`, which the handoff of the herdr skill sets.
- **Handoff:** the button at the active coordinator opens the page of the space in `tenant.hc-roles`. That page shows a preview, and its start puts the command into the input line of the coordinator. The person comes back and presses Enter there. The helper behind that page decides whether a handoff is due: below its limit of tokens it sends the models of the roles instead. Without that plugin there is no button.
- **The other tabs:** all agents are tiled and visible. The number of columns is that of the smallest square that holds them: 1 for one agent, 2 for up to four, 3 for up to nine. A cell of a terminal is twice as high as wide and the page is wider than high, so equal numbers of columns and rows leave each terminal the best of both. The tiles of the last row share its width. The order is that of the starts, so the others keep their order when an agent comes or goes. One press makes a tile large, and one makes it small again.
- **Phone:** the same tabs, each a list with one open agent.
- A terminal that "Split" starts here has no role. It shows under "Other", and the page stays where it is.

**Keyboard:** the rules below count here too, and they are stricter, because the tiles move by themselves. No terminal has the keyboard until the person chooses one with a press, `Tab`, `Alt+Down` or "2 need you". It stays with that terminal when tiles move. No terminal has it after a change of the tab or the space, when the terminal ends or gets another role, or when a plugin changes. A press on a tile, a tab or a button that came or moved by itself less than half a second before reaches nothing, and then no terminal has the keyboard: the press was meant for what was there before. The page looks at where these parts are, so the reason does not matter: an agent that starts or ends, another active coordinator, "2 need you" that comes before the tabs, or a change of a plugin, which also makes a large tile small. A file or text that is dropped there in that time goes nowhere too, and the browser does not open it. What the person moves (a tab, a fold, a large tile, the scroll) stops no press. "Window" goes to the terminal used last. When that one ended, the window says so, and no terminal has the keyboard.

**Size:** a tile attaches as each view does (`tenant.hc-terminal`, "Size").

- While the person uses this page, each terminal that it shows gets the size of its tile, so its program uses the tile. The window gives it the size of the view again.
- A Herdr window or another page takes the size of a terminal when the person uses it there. The tile then draws the terminal scaled down. A page in the background takes nothing.
- Limit: a look at the team changes the size of the terminals that a Herdr window shows at the same time. The Herdr window takes its size back with the next key or the next focus there.

## The menus

| Where | Entries |
| --- | --- |
| The arrow at the tab of a view | Mark as seen (for an agent that is done), Split right, Split down, Move, rename or pin, Files of its folder, To-do list of its folder, Close the terminal |
| A right click or a long press on a tab, or `Shift+F10` on it | Rename the tab, New tab in the space, Close the tab |
| The ⋯ in the head, or `Alt+Shift+M` | both, for the terminal in use and its tab; on a phone the only one |

Two entries go to another page: "Files of its folder" to the terminal in `tenant.hc-files`, "To-do list of its folder" to the list of `tenant.todos` for the folder in which the terminal is now. Each shows only while its plugin is installed, and only for a terminal of this machine, because both pages know no other folders. The to-do list has no entry while the path of the folder has a `.` or `..` in it (hc names the folder of a new terminal as the start gave it, for a moment) and when the folder is deleted. Back leads to the terminal that was in use. For its chat there is the switch at the view.

Every other entry belongs to `tenant.hc-start`: its form, its sheet and its questions open over this page, with the terminal, the tab, the space and the side filled in. "Mark as seen" is one press without a question. Without that plugin the menus have only the two links, and a tab has none. While the link is lost, no entry can be chosen.

- The keys that split start a shell at once, without the form (see "Keys").
- A split puts the new terminal beside the view of the menu, and Herdr shows it there too. The "split" command of the pane layout is another thing: it starts nothing, and arranges the views that are there.
- The new terminal comes a moment after its start. It gets the keyboard then, unless the person pressed a key before.
- A terminal in no space has no split, and "In no space" is no tab.
- From the choice of an entry until its dialog closed, no key and no focus goes to a terminal. A key that is pressed before the dialog shows goes nowhere. "Mark as seen" shows no dialog and holds nothing back.
- When the dialog cannot show, the terminal in use has the keyboard again. A press in a view also ends the wait.
- Pi Roam draws the page anew when any plugin is changed, installed or switched off, and an open dialog goes with it. No terminal has the keyboard then, so the rest of a typed name and its Enter go nowhere until the person chooses a terminal. It is the same when `tenant.hc-start` goes away, or when a plugin changes the shared sheets.

## Keys

| Keys | What they do |
| --- | --- |
| `Alt+Down`, `Alt+Up` | next, previous agent |
| `Alt+Shift+Down` | next agent that needs you |
| `Ctrl+1` to `Ctrl+9`, also with `Shift` | tab of the space by its number |
| `Alt+]`, `Alt+[` | next, previous tab |
| `Alt+1` to `Alt+9` | space by its number |
| `Ctrl+Shift+D`, `Ctrl+B` `V` | split right: a shell beside the terminal with the keyboard |
| `Ctrl+Shift+E`, `Ctrl+Alt+Shift+D`, `Ctrl+B` `-` | split down |
| `Ctrl+Shift+W`, `Ctrl+Shift+X`, `Ctrl+B` `X` | close the terminal with the keyboard |
| `Alt+H`, `J`, `K`, `L`; `Alt+Left`, `Alt+Right`; `Ctrl+Alt+Shift` with an arrow | go to the terminal on the left, below, above, on the right |
| `Alt+Shift+H`, `J`, `K`, `L` | swap the terminal with the one on the left, below, above, on the right |
| `Ctrl+Shift+Z`, `Ctrl+Shift+Enter` | make the terminal large in its tab, and show all again |
| `Ctrl+Shift+T`, `Ctrl+B` `C` | a new tab with a shell |
| `Ctrl+B` `Ctrl+B` | a `Ctrl+B` for the program |
| `Ctrl+Shift+M` | terminal or chat |
| `Ctrl+Shift+B` | rail |
| `Alt+Shift+M` | the menu of the terminal in use and its tab |
| `Alt+Shift+T` | from the window to the team, and back |

In the team, a tab is one of its tabs and the next agent is that of the tab. The rail and its key are only in the window.

They are commands of Pi Roam: a person changes them in its keys editor. On a Mac `Ctrl` is `Cmd`. They work while a terminal has the keyboard, so a program in the terminal does not get them. The commands of Pi Roam's pane layout (split, zoom, move, close) work on the views too.

### Split and close

These are the keys of Herdr. `tenant.hc-start` does the work: this plugin only asks its component `dialog`.

**Split** starts a shell on the machine of the terminal with the keyboard, in the folder where that terminal is at this moment. No form shows. A terminal in no space has no split.

What the person types from the key to the new terminal belongs to this one start:

- Text waits, and the new terminal gets all of it in order. Text is each character, also one with AltGr (Option on a Mac) that is no command, `Enter` and `Backspace`. A held character repeats.
- A key that is still held counts as text only with the same modifiers as at its press: Shift+Enter does not go on as Enter.
- Everything else ends the wait: a paste or a drop, which goes nowhere itself, a command, a second split, a key with Ctrl, Alt or Cmd, a press, a way to another terminal, a composition of an input method, a window that loses the focus, a refusal of hc, a terminal that ends or loses its link before it takes keys, or 10 seconds from the key to a terminal that takes keys.
- Then the whole text is dropped, never only a part of it, and a notice says so. The new terminal shows when it comes, but it does not take the keyboard. A second split starts nothing. A start that was not sent to the server yet is not sent any more.

**New tab** (`Ctrl+Shift+T`, or `Ctrl+B` `C`) does the same in a tab of its own: a shell in the folder where the terminal with the keyboard is at this moment, without a form. The tab comes just after the tab of that terminal and has no name, so it shows its number. When that terminal ends or goes to another tab before the start, nothing starts. All rules for the typed text above count here too.

**Close** ends a plain shell at once. A terminal with an agent, a running program or a helper gets the same question as in the menu. The server of `tenant.hc-start` decides this at the moment of the close from what hc says then, and it asks when hc does not say enough (its README, "For other pages"). The menu always asks. A held key closes one terminal, and the next keys reach none, also while the page still shows the closed one.

- When a split, a new tab or a close can do nothing, a notice says why, and no terminal has the keyboard until the person chooses one. This is so with an old list, without `tenant.hc-start`, and for a split or a new tab in no space.
- The program and the browser do not get these keys, also when they can do nothing now. During a composition this counts only for a key with Ctrl, Alt or Cmd: a plain character that a person bound stays text.
- On a Mac, Cmd takes the place of Ctrl in `Ctrl+Shift+…` and `Ctrl+Alt+Shift+D`. `Ctrl+B` stays `Ctrl+B`.
- **`Ctrl+B`** waits for the next key, without a time limit, and a hint shows. It waits for the one terminal that has the keyboard: `Escape`, a press, another window, and each move of the keyboard end the wait. When the next key completes nothing, the program gets both keys.
- `Ctrl+B` waits only while a two-step key of this plugin starts with it. A person who wants it for the program takes these keys away in the keys editor. A two-step key of their own must start with Ctrl and a key: a first step without Ctrl goes to the program.

### Move, swap and zoom

These are the keys of Herdr too, with its rules. They act on the terminal with the keyboard. The program gets none of them, also when nothing can move. On a phone they do nothing.

- **Move** goes to the nearest view in that direction. When two are equally near, it takes the one that was used last. The keyboard is there at once, so the next key goes to the new terminal. At the edge nothing happens. A held key goes on. `Alt+Up` and `Alt+Down` are the previous and the next agent, as in Herdr.
- **A terminal that takes no keys yet** can have the keyboard: a tile that was not drawn while another one was large, or a view in another tab. While it attaches for the first time in its view, the text waits for it by the rules of the split key above: it comes whole and in order, or not at all with a notice, and no terminal has the keyboard then. A paste before any text ends this wait too, and so does a file: on this terminal it goes nowhere, on another one it is taken. A chat that turns into a terminal counts as a new view. Another move before any text is no loss.
- **A terminal that attached before and lost its link** gets nothing later. With the first key, paste or file that goes nowhere, or when the link is lost within 8.5 seconds after typing, no terminal has the keyboard any more, also when the link is back, and the terminal says that the text may not have arrived (the README of `tenant.hc-terminal`, "A lost link"). Choose a terminal to go on: with a press, a move, or `Tab`. `Ctrl+B` is such a key too. A loss without any input in that time changes nothing. It is the same when the terminal connects anew after the page was hidden, and after a move into a terminal without its link.
- **A held key** does only what its first press did. When `Shift`, `Alt` or `Ctrl` comes or goes while it is held, its repeats do nothing: a swap does not go on as a move, a move types no letter, and a letter for the program does not become a move. A tap of another key meanwhile changes nothing. This counts for every key and in every field of the page, and also while a terminal is waited for.
- **Swap** changes the places of two views in the shared layout, so Herdr and each other screen show it. The sizes stay with the places, and the keyboard stays with its terminal. Which view was used last does not count. A held key swaps one time. While one view is large, nothing is swapped and a notice says so. It is the same when one of the two terminals has ended, or has two panes in the tab: the page shows only the first of them. One thing is not as in Herdr: a stack goes on to show the same place, where Herdr shows its first view.
- **Zoom** makes the view fill its tab. The shared layout does not have it: each page and each Herdr window has its own, for each tab. While a view is large, a move makes the neighbour large, a split and the close of the large view show all again, and another tab changes nothing. A tab with one view has no zoom.
- **In the team**, a move goes between the tiles, or between the open coordinators. The zoom makes a tile large and small. The coordinators have no zoom, and the team has no swap, because its order is that of the starts: a notice says so. A new tab shows under "Other", and the page stays where it is.

**In a chat**, a move gives the focus to the message field when the field takes text. Without one (an agent that takes no text here, or that asks a question) the view has the focus, and typed text goes nowhere. When the chat is still being read, the field gets the focus as soon as it comes, unless a key or a press came before. Then the view has the focus until the person goes to the field.

- The key of the move types nothing in the field, and no text for a terminal goes there.
- From the field, all keys of this page work as from a terminal, also `Alt+Left` and `Alt+Right`. So these keys do not edit the message: on a Mac, `Option+Left` and `Option+Right` move to the other view and not by a word, and `Ctrl+Shift+Z` (`Cmd+Shift+Z`) makes the view large and does not redo.
- Every other key belongs to the field: `Enter` sends the message, and the arrows alone move the cursor.

A browser keeps some keys. Measured with real key presses in Chrome on Linux:

| Keys | In a browser tab | In an app window (`--app`) |
| --- | --- | --- |
| `Ctrl+Shift+D`, `Ctrl+Shift+E`, `Ctrl+Alt+Shift+D` | reach the page | reach the page |
| `Ctrl+Shift+X` | reaches the page | reaches the page |
| `Ctrl+B` and its second key | reach the page | reach the page |
| `Ctrl+Shift+W` | **closes the browser window with all its tabs** | reaches the page |
| `Alt+H`, `J`, `K`, `L`, also with `Shift` | reach the page | reach the page |
| `Alt+Left`, `Alt+Right`: the browser does not go back or forward | reach the page | reach the page |
| `Ctrl+Alt+Shift` with an arrow | reach the page | reach the page |
| `Ctrl+Shift+Z`, `Ctrl+Shift+Enter` | reach the page | reach the page |
| `Ctrl+Shift+T` | **opens the last closed tab of the browser** | reaches the page |

In a tab use `Ctrl+Shift+X` or `Ctrl+B` `X` to close a terminal, and `Ctrl+B` `C` for a new tab. A window manager can take `Ctrl+Alt+Shift` with an arrow before the browser gets it.

### Which terminal has the keyboard

The keyboard goes to another terminal only when the person moves it: with a press, `Tab`, a key above, Back or a link. When the terminal in use ends, or its machine goes away, the page shows another one, but no terminal has the keyboard. A note says so, and typed text goes nowhere until the person chooses a terminal. A machine that is back within 10 seconds shows its terminal again, also without the keyboard, unless the person chose another one in the meantime. A change of a plugin does not end this. A return from another page gives the keyboard back, except when a change of a plugin took a dialog away.

- A terminal that the address names but that comes late, for example after Back, shows when it comes. It gets the keyboard only when no terminal has it then, no key was pressed while none had it, and no plugin changed while none had it. A press or a typed key in the terminal that has the keyboard ends the wait: the page stays there.
- After the terminal in use ended, `Tab` does nothing until no key was pressed for one second, and a held `Tab` does nothing. Such a `Tab` was meant for the shell that is gone.
- The terminal in use always shows. When it is behind another one of its stack, the page brings it to the front, and when another screen closes its view, that view stays here until the person goes to another terminal. When the person closes the last view of a tab, no terminal has the keyboard.

## What the page keeps

For each person and device, in the slots of Pi Roam: which terminals show as a chat; the terminals used last, and with them the view in front of each stack; the view made large in each tab; the folded spaces; whether the rail shows.

## The shared layout

The splits, their sizes, the stacks and the closed views are in the document `herdr-app` of the core of each machine, which a Herdr window reads and writes too. So a reload, a second screen and the Herdr window show the same.

- **What writes:** a drag, a swap, a resize, a stack, a split, a close or an opening of a view by the person. To open the page, to go to a terminal that is not closed, and the zoom write nothing. A small screen shows one view at a time and writes nothing.
- **Two writers:** each change is made on the newest document and is written only over the version that it was made from. When another writer was faster, the plugin makes the change again on the new document, up to 5 times. Members that the plugin does not know stay. A row, column or stack that is left with one part or none gives way as in Herdr, but it stays when it has a `floating` list or a member that Herdr does not know: Herdr has no rule that keeps them.
- **A change that was not made** (no link to hc, a view that is gone, a refusal) shows as a notice, and the page then shows the layout of hc. When the link ends during the write, the notice says that the change may not be saved: nobody knows. While the link is lost, no change goes out.
- **What it never writes:** a document whose `spaces` is no list, or a tab with a part of an unknown type, as a newer Herdr can write it. A change of the person then shows the reason. With one unknown part anywhere, the server places and removes nothing in the whole document. A terminal that a `floating` list names gets no pane beside it. The page shows such terminals by their labels. No document at all is a new layout. As Herdr, the plugin writes nothing on a machine that hc calls temporary.
- **A closed view** keeps its place. The member `roam.closed` of the tab names its terminal. Herdr keeps that member and does not read it: its window goes on to show the pane. The rail opens the view again.
- **A new terminal** with the label `herdr.space` gets a pane in the tab that its labels name, by the rules and with the ids of a Herdr window. hc does not tell whether a window runs. So the server of this plugin waits 5 seconds: a running window places a new terminal within a second or two, and then nothing is left to do. If both write at the same moment, one write loses its version and sees the pane of the other one. The plugin tells hc to keep the terminal, as Herdr does, so after a crash it comes back as a shell. It does this without an open page, for each connected machine. A change of the person places only the terminals that it names, and at once.
- **A terminal that Herdr closes** gets no pane again while the window ends it. A window takes all panes of a closed tab or space out at once and then ends one terminal after the other, which can take much longer than 5 seconds. So for 10 minutes the server places no terminal whose pane it saw leave the document. When it sees other labels on the terminal, as after most moves of `tenant.hc-start`, it places the terminal without that wait. A move back to the labels that the terminal had before looks like a close, so the pane comes after the 10 minutes. A program that still runs 10 minutes after the close of its tab gets a pane again. The server forgets all this when the plugin starts anew. Until such a terminal ends, the page still shows it where its labels put it.
- **An ended terminal** loses its pane in the same way, by Herdr's rule: only when its program ended or was killed, or when hc has no record of it. The pane stays while a new terminal waits its 5 seconds for a pane in the same space or tab, so both keep their names when an agent is replaced. When hc gives no answer about that new terminal, the pane stays too, and the next round asks again; when hc says that the new one ended or refuses to keep it, the pane goes. A pane with a `floating` list or a member that Herdr does not know stays, and so does a tab with something floating in it, also without a tiled pane. The other members of a tab or space go with it, as in Herdr.

## Where the layout comes from

The labels of the terminals are only half of it. Herdr keeps the spaces, tabs and splits in the document `herdr-app` of each machine's core (`doc.get`), with order, names and nested splits. The labels (`herdr.space`, `herdr.tab`, `herdr.split`) only place a terminal that no document names. So `layout.ts` takes the document first, and then the labels with Herdr's own rules. Each live terminal is in exactly one tab, also when a document or a label is missing, doubled or odd: the first place counts.

## How pages of other plugins show here

A plugin cannot import a view of another one. The page takes the other plugin's app from Pi Roam's registry `Apps` and draws its component with a route of its own. This is what Pi Roam does with an app, so the views share the connection, the sign-in and the commands. A frame would start the whole page once for each view, and would keep the keys of this page out. The splits are Pi Roam's `PaneLayout`.

Two things follow, and a change of those plugins can break them:

- `pane-view.module.css` hides the inbox beside a chat (`data-hc-inbox`) and the links to the lists of all terminals and chats.
- `keyboard.ts` knows the message field of a chat (`data-hc-message`), the field of a terminal page (`data-hc-terminal`) and when it takes keys (`data-hc-terminal-state`: `live`, or for the first time soon with `connecting`), and its event `hc-terminal-cut-off`, when input may be missing. Alone on its page, a terminal takes the focus when it starts, types a key that is pressed while nothing has the focus, and keeps the keys of commands. Inside an element with `data-hc-pane` it does none of this, because with several terminals a key could reach the wrong agent. `keyboard.ts` gives the keyboard to the pane that the person chose, and to no other. The element around a view can take the focus, so a selection with the mouse leaves the focus there, and `keyboard.ts` brings the next key back to the terminal. For that it listens on the window, before the terminals.
- `start-dialog.ts` is a copy of the contract of the component `dialog` of `tenant.hc-start`: change both together.

## Limits

- A view attaches to its terminal with the size of the view. While Herdr shows the same terminal, the rules of `tenant.hc-terminal` say whose size counts ("Size").
- This plugin marks an agent as seen only by "Mark as seen". With the plugin `tenant.hc-agents`, a look at a done agent here marks it too.
- A terminal has two heads: the tab of the view, and the head of the terminal's own page.
- The view of a terminal in no space cannot be closed or arranged: no document names it.
- A view cannot be dragged to another tab. "Move, rename or pin" moves its terminal.
- After a resize, split or move, sizes can jump a little when hc answers: in a row inside a row, in a column inside a column, and with closed views. The page and hc share out the room there by different steps. The sizes of hc count.
- The layout of a machine that is not reachable does not show until it is back.

## The core

The page finds the local core as hc does: `HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<HC_SESSION or default>.sock`, with `/run/user/<uid>` when that variable is not set. On macOS without `XDG_RUNTIME_DIR` the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule for a system without a runtime folder. It was not tried on a Mac: when the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## Develop

`docs/branches.md`, "Local plugins", has the commands to check and to install it. `npm test` runs the server tests against `test/stand-in-core.ts` (who may read, that opening a page only reads, odd layouts, two writers at the same time, unknown members), tests of the writer of the layout with a core in memory (the place of a new terminal, a closed tab, a replaced agent, floating blocks, unknown documents), and the page tests with a stand-in for the terminal page (where typed keys go in the window, and in the team while its tiles move; the keys that split, close, move, swap and open a tab; that a small screen writes no layout).
