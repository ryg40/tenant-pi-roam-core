# Start in hc

Starts a terminal or an agent of hc, the terminal core of Herdr, from the browser, and renames, pins, moves and closes it. Only an owner sees it; the server refuses each other person and each session's agent.

- **Page** `/?app=tenant.hc-start.start`: the form, and the terminals of all machines in their Herdr spaces. A row opens the terminal's page (`tenant.hc-terminal`); its ⋯ has the actions. Without that plugin there is no link. After a start the page of the new terminal opens while the form shows and is what you used last. Else, and without that plugin, the form names the new terminal.
- **Page with a folder** `/-/~folder/<path>?app=tenant.hc-start.start`: the same page with this folder of this machine in the form. The address fills in the folder only: nothing starts without a press, and a folder that is not there is refused at the press.
- **Panel**: the plus button in the title bar opens the same form over any page.
- **Other pages**: the component `dialog` (below, "For other pages").

The plugin talks to hc's local core over its Unix socket (`HC_SOCKET`, else `$XDG_RUNTIME_DIR/herdr-core/<HC_SESSION or default>.sock`). It never starts a core: the window of hc does (`tenant.hc-window`). It reads the list every 2 seconds while a page shows it, and not at all without one. A start or a change goes on when its page leaves, and the next page does not wait for it.

Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## The programs

The page offers a shell and the programs of `tenant.hc-start.json` that the machine has. It sends the id of one, never a command. Without a file the list is the one of `harnesses.ts`, with `pi` in it. A file replaces it:

```jsonc
{
	"programs": [
		{ "id": "pi", "name": "Pi", "run": ["pi"], "options": "pi", "models": ["provider/model"] },
		{ "id": "top", "name": "top", "run": ["top"] }
	]
}
```

- `run`: the program and its first arguments, each an element of its own.
- `options`: `pi` offers a model (`--model`) and a thinking level (`--thinking`). Without it the program takes neither. The core edition leaves out a program with other `options`, and the form names it.
  A program without `options` is your own command: each edition offers and starts it, also the core, whatever program it runs.
- When the shell of this machine finds no `pi`, an install of the core edition starts the Pi that it brings: [Pi for the terminal](../../docs/branches.md#pi-for-the-terminal).
- `models`: the models to offer. Without it Pi has the `enabledModels` of its profile. The profile of another machine is not read: give `models` there.

The check asks the owner's interactive shell for each program, as Herdr does, and counts for a minute. An alias does not count.

## How a terminal starts

As Herdr starts it: the shell with no command, so hc takes the account's shell; an agent as arguments after the fixed script `"$@"; exec "$0" -i` in the owner's shell. The labels are Herdr's:

| Label | Value |
| --- | --- |
| `herdr.space`, `herdr.tab` | the place; a new id for a new one |
| `herdr.seen` | `0` |
| `herdr.launch` | `p` and the id of this start |
| `where` | `<folder> / <name of the tab, or 1>` for a new space, or `<project> / coordinator` for a thread that needs a coordinator |
| `herdr.tab.name` | the name, for a new tab that has one |
| `herdr.split` | the side, in a tab that has panes |

The last two are only there when the start names the tab or the side. Herdr's own window needs neither: it places its new pane itself. For a terminal from outside, each Herdr window makes the pane by these labels. When no window runs, the server of `tenant.hc-window` does it after 5 seconds.

A start has an id from the page. A second call with it finds the terminal by `herdr.launch` and starts nothing, also after a restart of the Pi and when the program ended since. When hc gave no answer, the page says so and offers to send the same start again. After a start on a slow machine without an answer, wait for the terminal in the left rail before you start it again.

Two cases remain in which a start that is sent again runs twice, because hc has no start with an id of its own:

- The Pi ended while hc was still starting the terminal, and the second call comes to the new Pi before hc lists it. Here a start takes a fraction of a second; on a slow or remote machine it can take up to 20 seconds. Look at the list before you send again after a restart.
- The first terminal ended and its record was removed (`hc rm`) before the second call, and the Pi restarted in between.

A folder must be an absolute path or begin with `~`, the home folder on the machine of the start, and must exist. On this machine the server looks itself. On another one hc runs `test -d` there, without a shell, and for `~` first a short `sh` that prints `$HOME`. When that gives no folder, nothing starts.

A split beside a terminal that is chosen (only from another page) has no label of its own: `herdr.split` names a side, and Herdr takes the tab's last pane for it. So the plugin writes the new pane into the shared layout (`herdr-app`) after the start, beside the chosen one, or beside the whole view when it is one of the tabs of a view, and the two get equal parts of its room (the README of `tenant.hc-window`, "The shared layout"). When a Herdr window placed it first, that pane moves there, except as the last tiled pane of a tab with floating panes: they would go away with the tab. While any part of the layout has a form that this plugin does not know, or a list of floating panes names the terminal, the plugin places nothing: the terminal could get a second pane. When this write fails, the terminal runs all the same, at the place of its labels. A start beside a terminal that ended or went to another tab is refused, and so is a new tab after it. The plugin looks at the list of the terminals and then at the layout, just before the start; the folder on another machine is checked at that time too. hc has no start under a condition, so a terminal that ends or moves after that look does not stop the start: a split then goes where the terminal is now, and a new tab after the one where it was.

### The label `where` and the coordinator

The kit of the agents reads `where` when a session starts. When the text after its last ` / ` is exactly `1` or `coordinator`, that terminal becomes the coordinator of its space. A coordinator that is there already wins.

- **Without the desktop app**, only this plugin writes it. The terminal form gives it only to the first terminal of a new space. The thread form knows whether a project needs a coordinator, so it can give it to a new tab of an existing space too.
- **With the desktop app**, the app writes its own text for each terminal over it. It does not write a text again that is equal to its last one for that terminal: after a move, the terminal can then have no label.
- The label tells where the terminal was started. A new name of the tab or of the space does not change it. A move takes it off. A move that is refused after that does not give it back: another move may have won meanwhile, and no label is better than a wrong one.
- So a first tab gives the role when it has no name, or when its name is `1` or `coordinator` or ends in ` / 1` or ` / coordinator`. With another name, such as `review`, it gives none.

To give the role by hand, set the label before the agent starts in that terminal:

```bash
hc label <terminal> where="<space> / coordinator"
```

## The first message of a thread

In Coding, press **+** on a project. Choose a program and model below the message and press Enter to start. Shift+Enter adds a line. On a touch screen Enter adds a line, and the button starts. This browser remembers the project's last successful choice. If the agent starts work while the form is open, its chat opens, even if it was already working when first listed. If you left and it worked while you were away, returning clears the box without opening the old chat.

- You can type before the list of terminals loads. Another form on the same computer reuses a successful program check for one minute. The open form keeps its list while you type. If the machine disconnects, the program check or the start reports it.
- Without a coordinator the new tab is `coordinator`. Otherwise it is `agent`, without the role.
- With `resume: { program, session }`, the program is fixed. The new coordinator continues that session in the same space, even if its last pane closed. Give Pi the absolute path of the session file for `--session`: an id from another folder would ask to fork. A second request to resume a session on the same machine is refused while the server starts it or hc shows it running.
- Before starting a coordinator, the plugin marks the old coordinator's plain shell in that space as `skill.role=retired-coordinator`. The kit can then give the role to the new agent without closing that terminal.
- Only programs with known `options` and without `--` in `run` take a first message here. The message goes into the program's arguments, not into the terminal as keystrokes. Other processes that can read those arguments can see the message. For Pi, a space before an initial `@` keeps the text from being read as a file name.
- While waiting for the first turn, the box keeps your message and shows which terminal to open, even after a reload. The box unlocks if the program or terminal closes, or the agent stays idle for five seconds. **Stop waiting** also unlocks it. The agent can still run in either case. If the terminal still runs, check it before sending the same message again.
- If the answer was lost, **Send again** uses the same start id. **Leave it** returns to the message. A reload before hc answers keeps the draft but not the unanswered order: check for the terminal before starting again.

## The chat of an agent

A chat page can write to a Pi, and answer its questions, only while that Pi names its session to hc and publishes its questions. Pi itself does neither, so each Pi that starts here on this machine gets a small extension with it: `--extension <data folder of the Pi Roam>/tenant.hc-start/extension-<hash>/pi-chat.ts`. It changes no setting of the user's Pi.

- It writes the record `desktop-chat` of the terminal: the ID of the session and the path of its file, again after `/new` and `/resume`, and nothing after the end.
- At the same moments it writes the record `pi-process`: the ID of the session and the process number of the Pi. With it the chat knows that the Pi in front is the one of the session, and sends it the first message. It is a record of its own, because the Herdr app writes `desktop-chat` too. hc and Herdr show nothing of it.
- It writes each question of the tool `ask_user_question` into `.local/state/herdr-app/chat-requests/` below the home folder, or into `$HERDR_CHAT_REQUESTS_DIR`, and gives the first answer file there to the tool. The tool comes from the npm package `@juicesharp/rpiv-ask-user-question`, which the user's Pi must have. Without it a Pi has no questions, and the rest works.
- It checks that folder each time: no part of its path below the home folder is a link, and only this user can read the folder itself. Of `$HERDR_CHAT_REQUESTS_DIR` it checks each part from `/`. The home folder itself, and what is above it, is not checked. When something is wrong, or when the record of another agent there cannot be read, the question stays in the terminal only.
- The files come from `extension/`. The plugin copies them into the data folder, because a Pi reads them again for each new session, and an update of the plugin removes its old folder. A Pi that runs keeps its version. The old copies stay: a few KB each.

**Beside the Herdr app.** Its extension (`pi-session.js`) does the same, and one Pi can load both, in any order. Both write the same text into the record `desktop-chat`. For a question, this extension waits until the other listeners of the event are done, and publishes nothing when there is a record for this call. So there is one record, and who published it takes the answer.

No extension gets:

- a Pi that somebody starts by hand in a terminal, also in a shell that started here;
- a Pi on another machine: the files are not there;
- a program without `"options": "pi"`, and one with `--` in its `run`: Pi takes no option after it;
- an agent that `tenant.hc-roles` starts: its helper `herdr-role-set` makes that command.

`extension/` comes from the chat pane (`mods-local/chat-pane/`) of [tenant-herdr](https://github.com/ryg40/tenant-herdr), a fork of [herdr-app](https://github.com/herdrdev/herdr-app), and is changed. Its license is Apache-2.0, not that of this repository: [extension/LICENSE](extension/LICENSE).

## The actions

Each action names the terminal by its address and the time it was made, and does nothing when that terminal is gone. Close, mark as seen, rename and move also do nothing when what they name changed since the page showed it. When Herdr writes its layout at the same moment, a rename or a move tries 4 times, then says that nothing changed.

- **Rename**: hc has no call to rename a terminal. Herdr keeps names in its shared layout (`herdr-app`): of the tab when the terminal is alone in it, else of the pane. The plugin changes that name there. An empty name takes it off.
- **Rename a tab** (only from another page): the name of the tab in the shared layout; for a tab that only labels name, `herdr.tab.name` of its terminals.
- **Pin**, **Mark as seen**: the labels `herdr.pinned` and `herdr.seen`.
- **Move**: the labels get the new place and lose `where`, then the pane leaves the layout, and a Herdr window places the terminal by its labels. While no window runs, `tenant.hc-window` places it after 5 seconds; without that plugin too, the terminal has its place by its labels only. A pane that holds more than a new one would, as of a newer Herdr, moves as it is: this plugin puts it at the right end of the tab, or into the new tab. When the layout does not have that place yet, the move is refused. A terminal stays on its machine. A space that loses its last pane goes away, as in Herdr; while other terminals of it have no pane yet, that move is refused. So is the move of the last tiled pane of a tab when panes float over the tab or over a part of it, or when a part has a member that Herdr does not know: they would go away with the tab. The move out of a tab with a part of a kind that this plugin does not know is refused too: other panes can be in it.
- **Close**: asks with the terminal's title, address, program, state and the number of helpers that end with it. The server reads the terminal again and compares the program, the state, the count of ended turns and the helpers' addresses with those of the question. When one differs, nothing ends, and the page asks again: the new question names what changed. It also offers the choice "Close it, whatever runs in it" for a program whose name, state or helpers change faster than an owner can answer. That order names the terminal only, by its address and the time it was made. A new question takes no answer for 1 second. Two things are not seen: a program that started in the last fraction of a second (hc lists it after 0.1 to 0.2 seconds here, and has no kill with a condition), and a second run of a program with the same name in a shell.
- **Close a tab** (only from another page): one question that names each terminal of the tab with its program and its state. The order holds what the question named for each one. When a terminal came into the tab, or one differs, nothing ends, and the page asks again. Each terminal is read and compared once more just before it ends; when one changed only then, those before it are gone already, it and the rest stay, and the page asks about them.

## For other pages

`dialog.tsx` provides the component `dialog` of `tenant.hc-start`. A page finds it by its name with `useComponent` and draws it while it asks for something; without this plugin the page finds nothing. The property `ask` is one of these:

| `kind` | With | What opens |
| --- | --- | --- |
| `terminal` | `address` | the sheet with all actions of the terminal |
| `close` | `address` | the question of its close |
| `close-by-key` | `address`, `created` | nothing for a plain shell: it ends at once. Else the question of its close |
| `seen` | `address`, `turn` | nothing: it marks that turn at once, and shows only a refusal |
| `split` | `address`, `side` (`right` or `down`) | the form, beside that terminal |
| `shell` | `address`, `created`, `side` (`right`, `down` or `tab`) | nothing: a shell starts at once beside that terminal, or in a new tab |
| `new-tab` | `space` | the form, for a new tab in the space |
| `rename-tab` | `tab`, and `name` if the page shows another name than the list here | the name of the tab. `name` is only in the title |
| `close-tab` | `tab`, and `name` as above | the question for all its terminals |
| `new-shell` | `machine` (`null`: this one) | nothing: a shell starts at once in the home folder of that machine, in a new space |
| `new-agent` | `machine`, the one that is chosen at first | the sheet for a new space with an agent |

`created` is when the terminal that the page shows started, in milliseconds as hc gives it: when another one has the address now, nothing ends and nothing starts.

Something shows from the first moment on, except for `seen`, `shell`, `new-shell` and `close-by-key`. A dialog does not go away by itself: when the terminal, the tab, the space or the link goes while it is open, it stays with what the owner typed, and says so.

`onClose` says that it is done or was left, `onStarted` gives the address of a new terminal. `onRefused` says why `shell` or `new-shell` started none. `onEnded` names the terminals that a close ended or may have ended, also before the lists change. Addresses and ids are those of the lists here, with the machine before them. hc is read only while the component shows. `tenant.hc-window` uses it and keeps a copy of this contract in its `start-dialog.ts`: change both together.

**`close-by-key`.** The server asks hc for the terminal and closes it in the same call; hc has no condition for a close. A plain shell is a terminal whose program reports no state, whose own process is the one in front, whose command is a shell without a script or a command to run, and which has no helper terminal. For everything else, when hc does not name the program in front, and when hc names another program than the shell of the command, it answers "asks", and the question opens. What hc does not know, it cannot tell: a program that started less than about 0.4 seconds ago, a job in the background, and a loop that the shell runs itself end without a question.

**`shell`.** The folder is Herdr's: that of the program in front, else that of the terminal's own process, else the one where the terminal started. For a terminal on another machine the second one is left out, because a process number means nothing here. On a Mac without a folder of the program in front, the start folder counts; this was not tried there. hc sees a new folder after about 0.4 seconds. When the folder is gone, nothing starts. With the side `tab` it starts in a new tab of the same space, and the plugin writes that tab into the shared layout just after the tab of the terminal, as Herdr does. When this write fails, the tab comes where a Herdr window or `tenant.hc-window` puts it: at the end.

**`new-shell` and `new-agent`.** Both start in a new space and keep the rules of the form: one id for each start, and the same check of the owner, the machine and the folder. The sheet has only the machine, the folder, the agent and, where the program offers them, the model and the thinking level. It offers the programs of the machine without the shell, and first the agent that this person started last in this browser. While the chosen machine is not connected, the sheet starts nothing. The folder stays the one that the sheet showed, also when its space ends. While the page is open, a start without an answer stays: both then show it with "Send again" and "Leave it", and start nothing new until the owner chose.

**The first terminal.** A second component, `first-terminal`, has the buttons "Terminal" and, when the list of this machine has a program with the id `pi`, one with its name. Each starts at once in the home folder, in a new space. With the property `opens` a shell opens without a press when hc never had a terminal here: hc lists none, also no ended one, and its shared layout was never written. The server checks this, and all pages that ask at the same time get the same terminal. `tenant.hc-window` draws the component while hc has no terminal, and sets `opens` in the core edition only.

## Differences to know

- A place or a program that is gone since the owner chose it stays chosen, and the start is refused: it never goes to another one.
- A new space has no name of its own: Herdr shows its folder's name.
- `hc run` leaves a program without `--keep` to the caller's end; the plugin sets `keep`, as Herdr does.
- For a shell that is no sh, bash, zsh, dash, ksh or fish, Herdr writes its own `PATH` into the script. The plugin does not: the terminal has the core's `PATH`.
- On another machine, `terminal.run` with `on` starts there and the address gets the machine's name. A machine that is not connected is named under the choice and cannot be chosen.
- On a machine without `sh`, Herdr tries PowerShell. The plugin does not: nothing can be started there.

## Develop

`sh plugins-local/check.sh hc-start <release>` formats, checks and tests. The tests use a stand-in core and never the real one. For a try by hand use a core of its own: an own `HC_SESSION` **and** an own `XDG_RUNTIME_DIR`.
