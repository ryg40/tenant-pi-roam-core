# Change or close a terminal

This page shows how you rename, pin, move, or close a terminal of `hc`.

Open [the list of all terminals](../README.md#open-it), and press ⋯ beside the terminal. The window of `hc` opens the same sheet with **Move, rename or pin…** in the menu of a view.

- **Rename.** Change **Name of its tab**, and press **Save the name**. When the tab has more than one terminal, the field is **Name of its pane**. An empty name takes the name off.
- **Pin.** Press **Pin** or **Take the pin off**. The Herdr app shows the same pin.
- **Mark as seen.** Press it when an agent finished and you know its result.
- **Move.** Choose a tab or a new tab under **Move to**. A terminal stays on its machine. A space that loses its last terminal goes away. A move removes [the label `where`](reference.md#the-label-where). A running coordinator keeps its role in the new space.

## Close a terminal

Warning: The program ends, its screen is gone, and the helpers that it started end too.

1. Press **Close the terminal**.
2. Read the question. It names the program, its state, and the number of helpers.
3. Press **Close the terminal** again.

If something changed since the question, nothing ends. The page asks again and names the change. For a program that changes all the time, choose **Close it, whatever runs in it** in the new question.

The page cannot see two things. One is a program that started in the last fraction of a second. The other is a second run of the same program in a shell.

## When a change is refused

The page says why, and what you can do. If `hc` gave no answer, the change may have happened, so look at the list first.
