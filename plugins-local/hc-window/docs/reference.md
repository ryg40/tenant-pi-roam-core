# Reference of the window

This page lists the keys, menus, addresses, states, widths, stored settings, and limits of the window of hc.

## Keys

On a Mac, Cmd takes the place of Ctrl, except in `Ctrl+B`. **Hotkeys** in the right rail [changes the keys](change-the-window.md#change-the-keys). They work in a terminal and in the message box of a chat, so the program in the terminal does not get them.

| Keys | What they do |
| --- | --- |
| `Alt+Down`, `Alt+Up` | Next or previous agent |
| `Alt+Shift+Down` | Next agent that needs you |
| `Alt+1` to `Alt+9` | Space by its number, from top to bottom |
| `Ctrl+1` to `Ctrl+9`. Also with Shift, except on a Mac | Tab of the space by its number |
| `Alt+]`, `Alt+[` | Next or previous tab |
| `Alt+H`, `J`, `K`, `L`, or `Ctrl+Alt+Shift` with an arrow, or `Alt+Left` and `Alt+Right` | Go to the terminal on the left, below, above, or on the right |
| `Alt+Shift+H`, `J`, `K`, `L` | Swap with the terminal on the left, below, above, or on the right |
| `Ctrl+Shift+Z`, `Ctrl+Shift+Enter` | Make the terminal large in its tab, or show all again |
| `Ctrl+Shift+D`, `Ctrl+B` `V` | New shell on the right |
| `Ctrl+Shift+E`, `Ctrl+Alt+Shift+D`, `Ctrl+B` `-` | New shell below |
| `Ctrl+Shift+T`, `Ctrl+B` `C` | New tab with a shell, after the tab in use |
| `Ctrl+Shift+W`, `Ctrl+Shift+X`, `Ctrl+B` `X` | Close the terminal that has the keyboard |
| `Ctrl+B` `Ctrl+B` | One `Ctrl+B` for the program |
| `Ctrl+Shift+M` | Terminal or chat |
| `Ctrl+Shift+B` | Show or hide the left rail |
| `Alt+Shift+F` | Fold the page beside or over the terminals or the chat in Coding, or open it again |
| `Alt+Shift+M` | Menu of the terminal in use and its tab |
| `Alt+Shift+T` | From the window to the team, and back |

- After `Ctrl+B`, the window waits for the next key without a time limit. Escape or a press ends the wait. If the next key has no meaning here, the program gets both keys. To give `Ctrl+B` to the program always, take away all keys that start with it.
- In the team, the tabs are those of the team, and the next agent is the next one of the tab. The coordinators have no large view.
- Going to a view, swapping, and making one large do nothing on a phone.
- While one view is large, or when one of the two terminals ended, nothing is swapped.
- The commands of the pane layout of Pi Roam work on the views too. Its "split" moves a view and starts nothing.

### Keys that a browser keeps

This was tried with Chrome on Linux:

| Keys | In a browser tab | In an app window (`--app`) |
| --- | --- | --- |
| `Ctrl+Shift+W` | **Closes the browser window with all its tabs** | Reach the page |
| `Ctrl+Shift+T` | Opens the last closed browser tab | Reach the page |
| `Ctrl+B` with its second key, and the other keys that split, close, swap, go to a terminal, or make it large | Reach the page | Reach the page |

A window manager can take `Ctrl+Alt+Shift` with an arrow before the browser gets it.

## Menus

| Where | Entries |
| --- | --- |
| The arrow in the line of a view | **Mark as seen** for an agent that is done, **Split right…**, **Split down…**, **Move, rename or pin…**, **Files of its folder**, **To-do list of its folder**, **Notes**, **Close the terminal…** |
| Right click in a terminal | **Copy** with a selection, **Paste**, then the entries of its view |
| Right click, long press, or `Shift+F10` on a tab | **Rename the tab…**, **New tab in** the space, **Close the tab…** |
| Double click on a tab | The form for its name |
| **+** after the tabs | The form for a new tab |
| **+** beside **Spaces** or a machine | **Terminal**, **Space with an agent…** |
| ⋯ in the head, or `Alt+Shift+M` | The entries of the terminal in use and of its tab |

- The entries for the folder show only for a terminal of this computer, and only with their plugin: `tenant.hc-files`, `tenant.todos`, or `tenant.notes`.
- A deleted folder, and a path with `.` or `..`, have no to-do list and no notes.
- Without `tenant.hc-start`, only Copy, Paste, and the entries for the folder are there.
- While the link to `hc` is lost, only Copy and Paste work.
- A terminal in no space cannot be split.

## Addresses

| Page | Address |
| --- | --- |
| The terminal used last | `/?app=tenant.hc-window.window` |
| The terminal `t7`, with its tab and space | `/-/t7?app=tenant.hc-window.window` |
| `t7` on the machine `laptop` | `/-/laptop/t7?app=tenant.hc-window.window` |
| A page beside the coordinator | `/-/t7/~beside/tenant.memory.memory?app=tenant.hc-window.window` |
| A page from the right rail, on half of the screen or over all terminals | The same with `~half` or `~full` in the place of `~beside` |
| A stored page beside the coordinator | `/-/t7/~artifact/<slug>?app=tenant.hc-window.window` |
| A tab of the team of the space `s1` | `/-/s1/workers?app=tenant.hc-window.team`, or `coordinator`, `scouts`, `reviewers`, `other` |
| A project in Coding | `/-/~hc/p/laptop/s1?app=pi.coding.app` |
| A page beside its chat | `/-/~hc/p/laptop/s1/~half/tenant.memory.memory?app=pi.coding.app`, or `~full` |
| The form for a new agent in the project `s1` | `/-/~hc/n/s1?app=pi.coding.app` |
| An agent in Coding | `/-/~hc/t/laptop/t7?app=pi.coding.app` |
| Commandr in Coding | `/-/~hc/commandr?app=pi.coding.app` |

After the id of a page comes the place in that page, for example `/~beside/tenant.memory.memory/x/y`.

If the terminal of an address is not live, the window shows another one of the same tab, else of the same space, else the one used last. It waits 10 seconds for the terminal before it changes the address. An address in Coding that names the agent in charge leads to its project.

## States

A space or a tab shows the first of these that one of its terminals has:

| State | Mark | Meaning |
| --- | --- | --- |
| **Needs you** | Red square | The agent waits for you, or it reported an error |
| **Done, not seen** | Blue dot | The agent finished, and nobody looked yet |
| **Working** | Yellow ring that turns | A turn runs |
| **Idle** | Grey ring | The agent finished, and somebody looked |

The window marks an agent as seen only with **Mark as seen**. With the plugin `tenant.hc-agents`, a look at the agent does it too.

## The left rail

- This computer comes first, then the other machines in the order of `hc`. Terminals that are in no space stand at the end.
- A "C" is the sign of a space with a coordinator.
- **Overview** goes to pinned agents first.
- The Git line shows the repository and the branch only when they differ from the name of the space, `main`, and `master`. `↑` counts the commits that the upstream does not have, and `↓` those that only the upstream has. The line is up to 30 seconds old and says nothing about changed files.
- **Prompts**, **Quota**, and **Hosts** are on at first, in the core edition also **Agents**.

### Which space is Commandr

It is the space with the name `commandr`, on any connected machine. Capital letters and an emoji at the start do not count. The name comes from the layout of `hc`. Without one there, it is the first part of the label `where` of its first terminal, else the name of its folder.

Commandr has the key `Alt+1`. When two spaces have the name, both stand at the top, that of this computer first.

## Widths

| Part | At first | Limits |
| --- | --- | --- |
| Left rail | 18rem (288 px) | 12rem to 30rem |
| Right rail | 16.25rem (260 px) | 12rem to 30rem |
| Page beside the coordinator | Half of the room between the rails | It and the terminals keep 20rem each |
| Page from the right rail, or beside a chat in Coding | Half of the screen | The same |
| Stored page beside the coordinator | Two thirds of that room | The same |

An arrow key moves a line by 16 px. The numbers in pixels hold for a text size of 100% and the first widths of the rails:

| Window narrower than | What happens |
| --- | --- |
| 1216 px | A page from the right rail gets less than half of the screen |
| 1188 px | Beside a page, the right rail folds and opens over the content. Without the left rail this happens below 900 px |
| 928 px | A page from the right rail covers all terminals |
| 868 px | The right rail folds also without a page, but only while the left rail shows |
| 768 px (48rem) | The window has its form for a phone |

- Beside a stored page, the right rail always opens over the content. A press outside or Escape folds it.
- A rail that you made wider gives way to its first width before anything else gets too narrow, the left one first.

At 800 px with the left rail and a page beside the coordinator, a terminal has only 18 columns. Hide the left rail to get 46.

## What the browser keeps

For each person, this browser keeps:

- the view that you chose for a terminal, the chat or the terminal, at every width, but not a chat that [opened by itself on a phone](work.md#on-a-phone)
- the last 200 terminals that you used, and the view that is large in each tab
- the open spaces, the folded machines and sections, and the blocks and rails that show
- the widths

The order of the spaces, the splits, their sizes, the stacks, and the closed views are in [the shared layout](shared-layout.md). Your keys are in your preferences of Pi Roam, and the list of the pages is in a file.

## The file of the pages

**Edit Pages** writes `tenant.hc-window.json` in the configuration folder of the Pi. `pi-roam paths` shows this folder in the line `config`. If you start Pi Roam with `--pi` or `--dir`, add that option to the command. A change of the file by hand shows on open pages without a reload.

```jsonc
{
	"pages": {
		"roam": ["tenant.todos.todos"],
		"servr": ["tenant.memory.memory"],
		"other": [],
		"inactive": ["tenant.quota.quota"]
	}
}
```

| In the file | The rail shows |
| --- | --- |
| No file, or no `pages` | All pages in their first sections |
| A page in no list | The page at the end of its first section |
| A page that this Pi does not have | Nothing. The page keeps its place |
| A page in more than one list | The page in the first of them |
| `active` and `inactive`, the earlier form | The pages of `active` in their first sections. The next save writes the four lists |
| A fault | The last good order, or all pages after a restart, and a line that names the fault |

The file of the administrator, `/etc/pi/tenant.hc-window.json` on Linux, comes first. With `pages` in it, nobody can change the list here.

A save changes only `pages`, and keeps comments and links. It puts a new file with the same owner, group, and mode in the place of the old one. A second hard link keeps the old text, and extended rights (ACL) are lost.

Warning: Do not edit the file by hand while somebody saves in the window. The save wins.

A save is refused when the file has a fault, a comment inside `pages`, or no right to write, or when the new file cannot get the owner or group of the old one.

## Limits

- A terminal takes the size of its view. The plugin `tenant.hc-terminal` says [whose size counts](../../hc-terminal/docs/size.md#while-a-herdr-window-shows-the-same-layout) while the Herdr app shows the same terminal. A covered terminal keeps its size until another viewer changes it.
- The view of a terminal in no space cannot be closed or arranged.
- After a split, a move, or a new size, the views can jump a little when `hc` answers.
- `hc` counts as lost after about 12 seconds without an answer. After that, the layout of another machine can take up to 10 seconds to come back. Until then its terminals stand where their labels put them.
