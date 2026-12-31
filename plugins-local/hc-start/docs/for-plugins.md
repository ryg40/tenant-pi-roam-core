# Use the start form from another plugin

This page is for the author of a Pi Roam plugin. It lists the components that start, change, or close a terminal of `hc` on your page.

Find a component by its name with `useComponent`. Without this plugin, you find nothing. A plugin cannot import from another one, so copy the declaration, and change both together. `tenant.hc-window` has its copy in `start-dialog.ts`.

| Component of `tenant.hc-start` | For | Declared in |
| --- | --- | --- |
| `dialog` | One action on a terminal, a tab, or a space | `dialog.tsx` |
| `first-terminal` | The buttons for a first terminal | `first-terminal.tsx` |
| `thread-start` | The first message of a project | `thread-start.tsx` |
| `model-choice` | The model of a live chat | `start-parts.tsx` |

## The component dialog

Draw it while you ask for something. The property `ask` is one of these:

| `kind` | With | What happens |
| --- | --- | --- |
| `terminal` | `address` | The sheet with all actions of the terminal opens |
| `close` | `address` | The question before the close opens |
| `close-by-key` | `address`, `created` | [A plain shell ends at once](#close-by-key). Else the question opens |
| `seen` | `address`, `turn` | That turn counts as seen at once |
| `split` | `address`, `side` (`right` or `down`) | The form opens, for a terminal beside this one |
| `shell` | `address`, `created`, `side` (`right`, `down`, or `tab`) | A shell starts at once beside the terminal, or in a new tab after its tab |
| `new-tab` | `space` | The form opens, for a new tab |
| `rename-tab` | `tab`, `name` | The field for the name opens. `name` is optional, and only for the title |
| `close-tab` | `tab`, `name` | One question for all terminals of the tab opens. `name` as above |
| `new-shell` | `machine`, `null` for this one | A shell starts at once in the home folder, in a new space |
| `new-agent` | `machine`, the first choice, as above | The form for a new space with an agent opens |

Addresses and IDs have their machine before them, such as `laptop/t7`. `created` is the start of the terminal in milliseconds, as `hc` gives it. If another terminal has the address now, nothing happens to it.

The dialog needs all four callbacks:

| Callback | Tells you |
| --- | --- |
| `onStarted(address)` | The address of the new terminal |
| `onRefused(why)` | Why `shell` or `new-shell` started nothing, or that nobody knows whether `shell` did |
| `onEnded(addresses)` | The terminals that ended or may have ended, before the lists change |
| `onClose()` | That the dialog is done, or that the person left it. `shell` never calls it. Take that dialog away after `onStarted` or `onRefused` |

A dialog stays open when its terminal, tab, or space goes away, or the link ends. It keeps what the person typed and says what is gone. `seen`, `shell`, `new-shell`, and `close-by-key` show something only when they fail or must ask.

While the page is open, a `new-shell` or `new-agent` without an answer stays there with **Send again** and **Leave it**. Until the person chooses, neither of the two starts anything new.

### Close by key

A plain shell ends without a question. It is sh, bash, zsh, dash, ksh, or fish at its prompt, started without a script or a command. It reports no state and has no helper terminal. In each other case, and when `hc` is not sure, the question opens.

Warning: `hc` does not know of all work in a shell. A job in the background and a loop that the shell runs itself end without a question. So does a program that started less than about 0.4 seconds ago.

### The folder of a shell

`shell` starts in the folder of the program in front. Without one, it takes the folder of the terminal's own process, but only on this machine and on Linux. Else it takes the folder where the terminal started. `hc` sees a new folder after about 0.4 seconds. If the folder is gone, nothing starts.

## The component first-terminal

It has the button **Terminal**, and one for the program with the ID `pi` if this machine has it. Each starts at once in the home folder, in a new space.

Set the required property `opens` to `true` to open a shell without a press if `hc` never had a terminal here. The server checks that `hc` lists none, not even an ended one, and that the shared layout was never written. All pages that ask at the same time get the same terminal. `tenant.hc-window` gives `true` in the core edition only.

## The component thread-start

| Property | Holds |
| --- | --- |
| `space` | The ID of the space. An empty one starts a new project |
| `name` | The name of the project |
| `machine` | Its machine, `null` for this one |
| `folder` | The folder of the agent |
| `hasCoordinator` | Whether a coordinator runs. If not, the new agent gets [the label for that role](reference.md#the-label-where) |
| `onStarted(address)` | The form calls it when the agent starts to work while the form is open |
| `resume` | Optional: `program` (its ID) and `session`. The new agent then gets the same label |

For Pi, `session` is the absolute path of the session file, which goes to `--session`. An ID from another folder would make Pi ask whether to fork.

## The component model-choice

It needs `program` (an ID), `machine` (`null` for this one), `value`, `disabled`, `label`, and `onPick(model)`. Without an exact model ID to offer, it shows `value` instead of a list.
