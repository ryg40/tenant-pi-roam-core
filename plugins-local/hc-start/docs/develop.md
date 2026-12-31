# Work on the plugin

This page is for a person who changes the plugin. It explains how a start and a change work, where they can go wrong, and how you test them.

## Check and test it

`sh plugins-local/check.sh hc-start <release>` formats, checks, and tests the plugin against a local release. The tests use a stand-in for `hc`.

Warning: A try by hand can close terminals that you use. Before you start, unset `HC_SOCKET`, which wins over the other two variables. Then set both `HC_SESSION` and `XDG_RUNTIME_DIR` to values of your own, for the test server and for its `hc`.

## How a start works

`launch.ts` starts a terminal as the Herdr app does. A shell starts without a command, so `hc` takes the shell of the account. An agent starts in that shell with a fixed script, such as `"$@"; exec "$0" -i`, and its command follows as arguments. The page sends only the ID of a program, never a command. `hc` keeps the terminal, so it does not end with the caller.

A start goes on when its page closes. The server reads the list of the terminals every 2 seconds, but only while a page shows it.

**No second start.** The page makes one ID for each start, and the label `herdr.launch` keeps it. A second call with this ID finds the terminal, also after a restart of Pi Roam or after the program ended. `hc` has no start with an ID of its own, so two cases stay open:

- Pi Roam ended while `hc` was still starting the terminal, and the second call comes before `hc` lists it.
- The first terminal ended, `hc` lost its record, for example by `hc rm`, and Pi Roam restarted, all before the second call.

**The folder.** The server looks for it on this machine. On another one, `hc` runs `test -d` there. For `~`, it first asks a short `sh` for `$HOME`.

**The last look.** The plugin reads the terminals and the layout directly before a start. If the chosen terminal ended or moved, the start is refused. A change after this look is not seen. A split then goes where the terminal is now, and a new tab goes after the tab where it was.

**A new coordinator from Coding.** If a plain shell in its space still has the role `coordinator`, that shell first gets the label `skill.role=retired-coordinator`. So the kit can give the role to the new agent.

## Who places the terminal

A Herdr window places a new terminal by its labels. Without one, [the server of the window plugin](../../hc-window/docs/shared-layout.md#what-the-server-writes-by-itself) does it after 5 seconds.

No label can name the terminal to split, or the tab before a new one. For these two, the plugin writes the shared layout after the start. If the write fails, the terminal runs at the place of its labels. The plugin writes nothing in these cases:

- A part of the layout has a form that the plugin does not know.
- A list of floating panes names the new terminal. It could get a second place.
- A Herdr window placed the terminal as the last tiled pane of a tab with floating panes. They would go away with the tab.

## How a change works

Each change of a terminal names it by its address and its start time, and does nothing to another one. **Mark as seen** also checks the turn number. A rename and a move also check the tab. If a Herdr window writes the layout at the same moment, the plugin tries 4 times, and then refuses the change.

- **Names.** `hc` cannot rename a terminal. The name is in the shared layout. For a tab that no window placed yet, it is the label `herdr.tab.name`.
- **A move.** The labels get the new place, and the terminal leaves the layout. Then it is placed like a new one. A pane with more in it than a new one would have, as from a newer Herdr app, moves as it is.
- **A refused move.** `where` stays off, because another move may have won meanwhile. No label is better than a wrong one.
- **A close.** The server compares the program, the state, the number of ended turns, and the helpers with those of the question. A new question takes no answer for 1 second, so a double click does not answer it.
- **A close of a tab.** The server checks the list of terminals first. If a terminal came into the tab since the question, nothing ends. Unless you chose **Close them, whatever runs in them**, the server also checks each program, before the first close and again directly before its own close. If a program changed only before its own close, its terminal and the rest stay, but those before it are gone.

## The extension beside the one of the Herdr app

One Pi can load both extensions, in any order. Both write the same text into `desktop-chat`. For a question, this extension waits for the other listeners, and publishes nothing if a record for the call is there. So each question has one record.

## Where it differs from the Herdr app

- For a shell other than sh, bash, zsh, dash, ksh, and fish, the Herdr app writes its own `PATH` into the script. Here, the terminal has the `PATH` of `hc`.
- On a machine without `sh`, the Herdr app tries PowerShell. This plugin starts nothing there.
