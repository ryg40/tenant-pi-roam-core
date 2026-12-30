# Work in the window

This page shows how you find a terminal, start one, arrange the views, and close them, on a computer or on a phone.

A space holds the tabs for one piece of work. A tab shows one or more views. A view shows one terminal, or the chat of the agent in it. A coordinator is an agent that leads a space and gives work to other agents.

## Find a terminal

1. In the left rail, press a space. It opens at the terminal that you used last there.
2. To see all terminals of the space, press the number beside its name. Its shells and closed views are in the list too.
3. Press a terminal.

The mark of a space is [the most urgent state](reference.md#states) of its terminals.

To go to an agent that waits for you, press **Overview**. Each press goes to the next one. When no agent waits, **Overview** opens the page of all agents.

Commandr, the coordinator that directs the others, stands above all machines. If the row says **not found**, press it to start one, and choose a folder with the name `commandr`.

## Type in a terminal

Press in the terminal, then type. If the page says **No terminal has the keyboard**, press in the terminal again. Another page says [why your keys can go nowhere](keyboard.md).

To write to the agent in its chat, press **Show the chat** in the line of the view. **Show the terminal** leads back.

## Start a shell or an agent

- **A shell beside the terminal.** Press `Ctrl+Shift+D` for the right side, or `Ctrl+Shift+E` for below. The shell starts in the folder where the terminal is now.
- **A shell in a new tab.** Press `Ctrl+B`, then `C`. It starts in the same folder.
- **An agent beside the terminal.** Open the menu of the view, the arrow in its line, and choose **Split right…** or **Split down…**.
- **An agent in a new space.** Press **+** beside the machine in the left rail, and choose **Space with an agent…**. **Terminal** there starts a shell in your home folder.

You can type for a new shell at once. [The text waits](keyboard.md#while-a-terminal-starts) until the shell takes keys, for at most 10 seconds.

## Arrange the views

Every screen and the Herdr app show the new arrangement too, but not a view that you made large.

- **Move a view.** Drag it by its title to an edge of another view. If you drop it on the middle or the title of the other one, both become a stack, with one view in front.
- **Change the size.** Drag the line between two views.
- **Swap two views.** Press `Alt+Shift+H`, `J`, `K`, or `L`: left, down, up, or right.
- **Make one view large.** Press `Ctrl+Shift+Z`. The same key shows all again.
- **Move a terminal to another tab.** Choose **Move, rename or pin…** in the menu of the view. You cannot drag a view there.

To go to the view beside you, press `Alt+H`, `J`, `K`, or `L`.

## Close a view or a terminal

To close a view, press the cross at its title. The terminal runs on. To open the view again, press the terminal in the left rail.

Warning: If you close a terminal, its program ends.

Warning: In a browser tab, `Ctrl+Shift+W` closes the browser window with all its tabs. Do not use it there to close a terminal.

Press `Ctrl+Shift+X` to close the terminal that has the keyboard. A plain shell ends at once. For an agent, a running program, or a terminal with a helper, the page asks first. A job in the background and a loop that the shell runs itself [end without a question](../../hc-start/README.md#for-other-pages).

## On a phone

You see one view at a time. The menu button opens the left rail, and **Team and pages** opens the right rail. The button ⋯ has the entries for the terminal and its tab.

- A coordinator opens as a chat when an agent runs in it and `tenant.hc-chat` can read its chat. Each other terminal opens as a terminal.
- After a view opened, only you change it. It stays when the agent ends, when its role changes, and when you turn the phone.
- After a reload, the page decides again. This browser keeps only the views that you chose, and it uses them at every width.
- When you go from view to view here, the splits of the tab stay as they are.
- A page from the right rail takes the whole screen, at its own address.
- In the team, each tab is a list with one open agent.

## When the link to hc is lost

The views stay, and a notice says that they are old. Wait: the page tries again by itself. If the notice has the button **Start hc**, press it.

If the notice in a terminal says that your text may not have arrived, press in the terminal, and look at its input line before you type on.

If a notice says that a change may not be saved, look at the layout when the link is back, and make the change again if it is missing.
