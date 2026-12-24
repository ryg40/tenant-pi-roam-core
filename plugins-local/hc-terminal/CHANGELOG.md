## [0.1.0]

### Added

- First version.
- The title bar link shows its name in the title bar's ⋯.
- Inside an element with `data-hc-pane` of another page, that page gives the focus and the keys, and the keys of its commands go to the commands.
- On macOS, the core of hc is found in hc's state folder.
- A held key does not run on into the program when it was pressed outside the terminal, for example Enter on a link that opens it, or when its Alt, Ctrl, Cmd or Shift came up first. Only a plain character goes on without Shift.
- Ctrl+click (Cmd on a Mac, a long press on touch) opens a web address, an OSC 8 link or a file of the terminal's folder in a new tab. Its real target shows first. Only `http` and `https` open, and no target that its text hides. When a program changes the text in place, the link is judged again.
- A pasted picture and dropped files are stored on the machine of the terminal, and their quoted paths are typed without Enter.
- After Paste in the key row the terminal has the focus again.
- The terminal always fits the page where the person is. A page in the background takes no size, also when it attaches, and no page takes the size back again and again from another viewer. The buttons **Fit to this page** and **Paste** are gone; Paste stays in the key row of a touch screen.
- After a split, a close or a drag on the page, a Herdr window that shows the same layout no longer keeps the size: the page takes it back one time for each use, within a few seconds, and only while its window has the focus.
- The size comes back also when the Herdr window sends two sizes 0.3 seconds apart, and after a second split just after the first one. A held key counts as one use.
- When a part of what the person typed may be missing, the terminal takes no more input until the person presses in it, and a notice says so. Before, the rest of the line could run as another command when a lost link was back. It counts as missing when it was typed without a link or at most 8.5 s before a loss, when the server dropped it, and when a file or a paste did not come. The server takes nothing more by itself then.
- What the person types during an upload or a read of the clipboard comes behind its text.
- A held key does not take the size of the terminal back again and again.
- A loss of input is also seen when the way to hc stood still for long while the output went on, when a page slept, and when you leave the tab just after you typed: Pi asks hc for a proof that the input arrived.
- While a file or the clipboard is awaited, the strip says that what you type waits, and has a **Cancel** button. A read of the clipboard ends after 30 seconds. A hidden tab cancels both.
- A large paste arrives whole when the tab is closed just after it.
- After a hidden tab, the text that stood in the input field is not typed a second time.
- A paste or an upload that is over holds no data any more and does nothing: a late refusal of the clipboard shows no warning, and a cancelled upload does not stop the input again or keep the next files away.
- **Copy** shows over the screen, no longer in the line above it. A page that shows the terminal in a pane can hide that line (`data-hc-terminal-head`).
- On the first visit, a terminal waits up to 1 second for its font. Before, the cursor stood beside the text, and the program got too few columns. A terminal that cannot be drawn connects no more after that wait.
- On a touch screen, a terminal gets its size one time when it opens. The key row shows from the start, and its keys are off until the terminal takes input.
- Shift and a drag with the mouse select output also while the terminal has the focus. In a program that uses the mouse, this is the only way to select.
