# Changelog

## [0.1.0]

- Start a shell or an agent in a space of Herdr, and rename, pin, mark, move and close its terminals.
- When a terminal changed before its close, the new question names the change and can close it whatever runs in it.
- For other pages: a component with the form, the sheet and the questions for a chosen terminal, tab or space; rename and close a tab; a split beside a chosen terminal.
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
