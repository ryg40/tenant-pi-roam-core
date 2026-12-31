# Changelog

## [Unreleased]

### Added

- In Coding, start a coordinator or another agent with a first message, or resume an ended session. The chat opens when the agent starts work. The project keeps your program, model and draft. A wait survives a reload. If you stop waiting or the agent stays idle for five seconds, check the linked terminal before sending again.
- The first terminal of a new space gets the label `where`. When the text after its last ` / ` is exactly `1` (a tab without a name) or `coordinator`, the kit makes that terminal the coordinator of the space, also without the desktop app, unless the space has one already. A move takes the label off, also when it is refused after that.
- In the core edition, Pi is in the list also when the machine has none: the install brings one. A `pi` of the machine comes first.
- For other pages: a shell in a new space of a machine at once (`new-shell`), and a sheet for a new space with an agent (`new-agent`) with only the machine, the folder, the agent, its model and its thinking level.
- `~` as the folder works on every machine, not only on this one.
- For the window of hc: the buttons for a first terminal (`first-terminal`), a shell or Pi in the home folder.

- A Pi that you start by hand in a terminal of hc can have a chat that takes text. The default Pi Roam writes the file `~/.local/share/tenant.hc-start/pi-chat.ts` at each start, with a copy of the extension beside it. The `pi` of the core edition and the launcher of a new tenant-pi load it. For another Pi, `docs/pi-chat.md` has the option to type.

### Changed

- Reload open pages after updating. Starting and resuming a chat need version 2 of the start contracts.

- The form keeps the space and the folder that it showed when its list changes. While the chosen machine is not connected, nothing starts.
- With `torch-light`, the page and its sheets have the forms of servr: a head card, panels with rows, and boxed fields. A terminal shows its state as a pill, with the same word. Without it, or with Pi's own colours, the state is a plain word and the forms look as before.
- The title of the page is "Start", and "New terminal" is the heading of the form.

### Fixed

- A Pi without a screen, such as `pi -p`, gets no control characters from the extension in its output.
- After an external editor, a change of the TUI mode, or Ctrl+Z and `fg`, the chat of a Pi that keeps its session in a file can take text again. Wait until Pi has finished, then write your next prompt in the terminal, or type `/reload` there. Before, only `/reload` helped.
- The questions of a Pi with `--no-session` stay in the terminal. They leave no file.
- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.

## [0.1.0]

- Start a shell or an agent in a space of Herdr, and rename, pin, mark, move and close its terminals.
- When a terminal changed before its close, the new question names the change and can close it whatever runs in it.
- For other pages: a component with the form, the sheet and the questions for a chosen terminal, tab or space; rename and close a tab, with the name that the page shows in the title; a split beside a chosen terminal.
- For a key of another page: a shell beside a terminal at once, in the folder where that one is now, the same in a new tab after its own (nothing starts when that one ended or moved meanwhile), and a close that asks only when more than a plain shell runs there.
- The sheet, the form and the questions for other pages show at once, stay open when their place goes away, and say so.
- An earlier start without an answer names its place.
- The title bar button shows its name in the title bar's ⋯.
- An address can name the folder that the form shows.
- On macOS, the core of hc is found in hc's state folder.
- A link to the terminal shows only while that plugin is installed. Without it, the form names the terminal that it started.
- A page that opens while a start or a change waits for hc shows the current list at once.
- The README says who places a terminal when no Herdr window runs: `tenant.hc-window`.
- A Pi that starts here on this machine gets an extension that names its session and publishes its questions, so its chat takes text and answers without the Herdr app. It works beside the extension of that app.
- A split, a rename, a move, a close and a new tab leave a pane with parts of a newer Herdr as it is, also when it is the pane that gets another place.
- A moved pane that is the whole tree of its tab leaves its old tab. A terminal does not leave a tab that has a kind of part which this plugin does not know: the tab and the other panes in it could go away with it.
- A split, a rename and a move take away no floating pane, also when it floats over a part of a tab, and nothing else that this plugin does not know. A new terminal gets no second pane when it can have one that this plugin does not see.
- A start whose answer comes late does not take away the record of a newer start that still waits. The programs of a machine that was chosen before do not take the place of those of the chosen one.
- After a start, the new terminal opens only while the form shows and is what you used last. Else the form names it, and you stay where you are.
- A split beside a chosen terminal gives the two equal parts of its room, also beside a closed or ended view and for a pane with a size in pixels. When the chosen terminal is one of several tabs of a view, the new one gets its place beside or below the whole view.
- A split or new terminal starts sooner: one connection to hc, only the machine of the terminal is read, a folder of this machine is checked without a program, and the answer does not wait for the list. A start and a close by key do not read the list, and the page is ready for them before the first key. As before, nothing starts beside a terminal that ended or went to another tab until the last look, just before the start; nor beside another terminal that got its address. A change after that look is not seen.
- When another computer gets the name of a machine while a terminal starts there, or while you rename or move one, its spaces and tabs stay as they are. A close, a split and a new tab by key do nothing when another terminal has the address of the one that you see.
