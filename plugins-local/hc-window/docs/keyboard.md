# Which terminal gets your keys

This page explains where a typed key goes, and why it sometimes goes nowhere. With many terminals on one page, a key in the wrong one could run a command there. So the window follows one rule: **only you move the keyboard.**

You move it with a press in a terminal, `Tab`, a key such as `Alt+L`, a file that you drop on a terminal, Back, a link, or a press that closes the view that you use. Nothing else gives the keyboard to another terminal.

When the window is not sure which terminal you mean, no terminal has the keyboard. A notice says **No terminal has the keyboard. Choose one to type in it.** Your keys go nowhere until you choose a terminal. The safest way is a press in it.

## When no terminal has the keyboard

| What happened | What the window does |
| --- | --- |
| The terminal that you used ended, or its machine went away | Shows another one, without the keyboard. A machine that is back within 10 seconds shows its terminal again, also without the keyboard |
| Something else that you used went away, such as a row in a rail or a field in a page | Waits for your choice |
| A dialog or a menu went away without you | Drops your keys until you typed nothing for 1 second. Then the keyboard is where it was before |
| A plugin was changed while a dialog was open | Draws the page anew, without the dialog |
| A split, a new tab, or a close could do nothing | Says why |
| A terminal lost its link within 8.5 seconds after you typed, or got a key without a link | Says that your text may not have arrived. Look at its input line before you type on |
| You dropped a file on a terminal that takes no input | The file goes nowhere |
| You closed the last view of a tab | Waits for your choice |

After a terminal ended, `Tab` works only when you pressed no key for 1 second. A `Tab` before that was probably meant for the shell that is gone.

In [the team](team.md), no terminal has the keyboard until you choose one, and none has it after you change the tab or the space.

## While a terminal starts

After a split or a new tab by a key, you can type at once. Your text waits, and the new terminal gets all of it in order. The same is true for a terminal that you go to before it is ready.

The wait takes text, Enter, and Backspace. Everything else ends it: a paste, a dropped file, a press, another command, a change to another window, or 10 seconds. Then the window drops the whole text and says so. It never types a part of it, because half of a command can do harm.

A terminal that had a link before and lost it gets nothing later.

## In a page beside the terminals

While the last thing that you used is in the page, no terminal gets a key. A press in a terminal, or a move to one, ends this.

A stored page can have scripts. When a script takes the focus by itself, the window takes it back. It cannot do that while the pointer is over the page.

At half of the screen, the terminal that had the keyboard keeps it if it still shows. A page over all terminals takes the keyboard, and **Fold** gives it back.

## In a chat

When you go to a view with a chat, the cursor goes into the message box, if the box takes text. The keys of the window work there too. So `Alt+Left` and `Alt+Right` go to another view and not to another word, and `Ctrl+Shift+Z` makes the view large and does not redo.

## Held keys

A held key repeats only what its first press did. When you press or let go of Shift, Alt, or Ctrl meanwhile, the repeats do nothing. A swap, a split, and a close happen once.

## After a menu, a dialog, or a fold

If you opened it from a terminal or with a press, you type on in the terminal. If you went to its button with the keys, the focus is back at the button. When a press closes the view that you use, the next view of the tab gets the keyboard. When you close a view or a page with the keys, the focus goes to the tab of the space. Press Enter there to go to its terminal.
