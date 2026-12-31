## [Unreleased]

### Added

- The `drawer` component shows the agent's terminal and the project's shells below a chat. It can start a shell. With a live agent, it can add selected output to the chat draft.
- On slow links, typed letters and Backspace show at once at the prompt of a shell too, when the shell marks the end of its prompt with one line in its settings (README, "Keys").

### Changed

- With the plugin `tenant.torch-light` and its Torch colours, the list of terminals has servr's forms: a head card, and the terminals as rows of a panel. The page of a terminal stays as it is.
- After a load of the page the terminals show one trip to Pi earlier: they no longer wait for the answer about the person.
- After a restart of the computer a terminal of this computer says that it is not ready yet, no longer that hc cannot reach the machine.
- Large outputs, and pages with several terminals, show faster: the style rules of the rest of the page no longer reach the rows of a terminal.
- Backspace in the input box of an agent shows at once on slow links, as typed letters do, and so does a letter typed right after it.

### Fixed

- Typed letters, corrections, and single-row Enter clears in an agent now stay for up to 5 seconds instead of 0.25 to 1 second. After a pause of more than 1 second, shown letters stay, new letters wait for the next echo, and Enter still clears the line. Plain Enter no longer covers lines that start with `!`, and a menu right below a single-row box that began empty ends pending guesses.
- While typed letters show at once in the input box of an agent, no thin line of its old cursor stands behind them, and the cursor keeps one colour.
- Without `XDG_RUNTIME_DIR` and a folder `/run/user/<uid>`, the core of hc is found in hc's state folder on Linux too.
- Without `XDG_RUNTIME_DIR`, a core of hc that runs is found also after the folder `/run/user/<uid>` appeared.
- **Add to message** below a chat puts the text into that chat, not into another one that was used last. A program in a terminal under a page that covers it no longer writes to the clipboard.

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
- A terminal that another view or page covers takes no size until it shows again. Before, one that started there gave its program the smallest one, and one that was covered later took its old size back from another viewer.
- A loss of input is also seen when the way to hc stood still for long while the output went on, when a page slept, and when you leave the tab just after you typed: Pi asks hc for a proof that the input arrived. A busy disk of hc does not count as a loss.
- A line between hc and another machine that breaks and is back at once counts as a lost link too. Before, text typed in between was lost without a word.
- While a file or the clipboard is awaited, the strip says that what you type waits, and has a **Cancel** button. A read of the clipboard ends after 30 seconds. A hidden tab cancels both.
- A large paste arrives whole when the tab is closed just after it.
- After a hidden tab, the text that stood in the input field is not typed a second time.
- A paste or an upload that is over holds no data any more and does nothing: a late refusal of the clipboard shows no warning, and a cancelled upload does not stop the input again or keep the next files away.
- **Copy** shows over the screen, no longer in the line above it. A page that shows the terminal in a pane can hide that line (`data-hc-terminal-head`).
- On the first visit, a terminal waits up to 1 second for its font. Before, the cursor stood beside the text, and the program got too few columns. A terminal that cannot be drawn connects no more after that wait.
- On a touch screen, a terminal gets its size one time when it opens. The key row shows from the start, and its keys are off until the terminal takes input.
- Shift and a drag with the mouse select output also while the terminal has the focus. In a program that uses the mouse, this is the only way to select.
- The command **Measure the speed of the terminals** writes how long each switch to a terminal takes: one line of numbers for each switch, without any text, in the data folder of the Pi, for 14 days. It is off at first (README, "Measuring the speed").
- Up to 10 recently shown live terminals stay attached in memory while hidden so returning opens them at once; hidden terminals take no keys or size, parse heavy output on a slow timer in small slices without drawing, bound initial and return readiness to a queue mark (parsing up to 50 ms synchronously on return—one slice that crosses 50 ms finishes—and finishing larger backlogs in animation frames with input off, or reconnecting if the link went stale), claim size once after the mark and parent layout settle, verify viewer and observer starts (`created_ms`), and detach on disconnect, end, replacement at the same address, sign-out, lost right, hidden tab or leaving the page.
- Ending a selection with the mouse copies the selected output (wrapped lines joined) and shows **Copied** over the screen without moving the terminal. A click and a blank or empty selection never touch the clipboard, and touch keeps the browser's menu. The command **Copy selected terminal text** turns this off or on for this browser.
- Live OSC 52 writes from each terminal that shows on a visible page copy up to 1 MiB of UTF-8 text, also without the focus; hidden and oversized writes show a short line instead, reads (`?`) are never answered, and invalid or replayed output writes nothing.
- When the browser refuses a clipboard write, a notice says so and offers **Copy** to write it in its own press.
- The page of an owner keeps one signed-in connection to Pi waiting while its tab is visible, so a terminal that was not kept opens in one trip to Pi instead of three. It serves one terminal and names it once. It passes the same checks of the owner and the sign-in as each other connection. Without one that is ready (after 2 minutes without use until the next press or key, over 4 waiting ones of one sign-in, or while the next one connects), a terminal opens as before.
- Pi attaches the two connections of a terminal to hc at the same time, which saves one trip to another machine. The page gets the first line only when both name the same start (`created_ms`). With an hc that names none, no terminal opens, and the page says so. An opening ends after 10 seconds, with more than 1 MB held, when hc closes one of the two without the end of the program, or when the page closes.
- A terminal takes keys in the frame that shows it: its marks `data-hc-terminal-state` and `data-hc-terminal-cut-off` change in the same moment as the terminal, no longer one frame later.
- A kept terminal comes back without a new measurement of its font and colours, and draws its page one time. Both are measured again when a font arrives or the zoom, the text size or the colours change. A terminal now also fits the page after a new text size.
- The first terminal connects while its font loads, and takes its size when the font is there (after 1 second at most), also when you switch to another terminal and back meanwhile. hc then gets the right size of a character too, also when the font comes while the connection opens. The file of the terminal engine loads before the first terminal shows, for an owner only.
- A program that asked for size reports (mode 2048) gets one only for the screen that the page has checked and drawn, and only with the size of a character measured in the view that shows. So another terminal that took the address gets no report meant for the old one.
- Ctrl, Shift and Cmd each open a link in a new tab on every system (Alt never does): Shift alone waits about 0.3 s on a still pointer so typing capitals flashes nothing, opens at the click only when no text is selected and the pointer stays in place so Shift drags select and copy as before, and Ctrl on a Mac opens once on `contextmenu` without showing the browser menu when the press began on a shown link.
- When a hidden page shows again, a terminal's own connection opens before the waiting one, which starts after the terminal's first sign from Pi or when its attempt ends. Before, the browser let the terminal wait for the waiting one.
- Local echo shows typed ASCII and Latin letters at once in a visual-only layer on slow links (>= 20 ms echo time), only inside the bordered input box of a known agent that is not `blocked`, not in a shell or another program that can hide a password. Nothing shows until a visible character came back, and again after a pause of more than 1 second between two keys. After input or a change that makes the text of the box unclear (a paste, a composition, an arrow, Tab, a control key, Enter, a time limit, a change of the status or the size, a new link, a hidden page), letters wait until the server says that the program had 150 ms to answer all older input; the answer comes behind that output, so an old answer proves no new key. While the terminal has the size of another viewer, letters wait too. Plain Enter covers a line of one row while the agent takes it, when no menu is open (not with `/` at the start, `@` or `\` at the end). Accepted limit: an agent that is killed by force leaves its box on the screen, and an agent can take hidden input with its box drawn; then letters typed at most 1 second after the key before them can show on this page for at most 1 second. Open by design: a program that answers later than 150 ms and ends in the same moment. **Show typed text at once** turns local echo off or on at once in this tab (other open tabs follow after a reload; on by default).
- During a sustained idle output flood, the page paces screen redraws to about 6.7 times a second (150 ms) while acknowledgements continue to follow parsing (hc can still send a fresh paint if parsing falls behind its 256 KiB window), and the server batches flood chunks on a 10 ms timer, flushing once buffered bytes reach 16 KiB after append. Forwarded input (keys, paste, files, mouse reports) and hc's `blocked` state bypass server holding; the first output after a pause or Enter, keys, scrolls, clicks and `blocked` prompts draw without flood pacing. When `blocked` arrives, the page flushes one parse slice and draws waiting output at once; when a flood stops without `blocked`, waiting output draws once parsing finishes and 30 ms of quiet time have passed since the last bytes arrived (plus server timer, network, parsing, and paint time); already-parsed output also draws at once when the program ends. Showing a link or sending a mouse report draws waiting output first (a link press opens what is shown), and keys on a live screen go out before any deferred redraw or server flush.
- When a visible terminal's output queue is empty, a live chunk up to 4 KiB parses on the next microtask (after a 12 ms cooldown so bursts stay batched in animation frames), and the speed recorder counts a draw for a typed key only when the drawn output arrived after that key, using the draw's real scheduling origin.
- The selection belongs to the terminal, as in the Herdr app. A drag goes on over the edge through the whole history, a double click takes a word and a triple click a line with its wrapped rows by the rules of Ghostty, and Cmd+A on a Mac selects all, as does Select All in the Edit menu of the Mac app. Output goes on while text is selected, and the selection follows its text without a time limit. Before, the screen stood still for up to 15 seconds, and then the selection was gone.
- Copied text has block characters (U+2580 to U+259F) too.
- A press in the terminal keeps the keyboard there, so Cmd+V, Ctrl+Shift+V and the browser's Paste reach the program right after output was selected.
- A program that uses the mouse hears no moves of a mouse with Shift, or of one that selects.
- Ctrl+V gives the program a picture or copied files of the clipboard, as Cmd+V does. Before, the program got only the key, and an agent on another machine found no picture. With a text (also beside a picture), with nothing or without the permission it stays a key; on Windows it pastes the text.
- A right click opens a menu with Copy and Paste, also over a program that uses the mouse, which no longer gets the right click.
- On Linux what a selection with the mouse, a key or the menu copies is the primary selection too, without the blanks at the ends of its lines, and the middle button pastes it. Over a program that uses the mouse the browser no longer pastes beside the click.
- On a Mac the mouse, links and selections meet the right column. Before, Safari and the Mac app could keep the wider cell of a stand-in font, about one column off in ten.
- Ctrl+Shift+C and Cmd+C without a selection go to the program, and Cmd+X and, on a Mac, Ctrl+Shift+C always do (keys with Cmd only to a program that asked for the Kitty keyboard codes). A key that copied ends the selection, so its next press goes to the program. Before, Ctrl+Shift+C could open the inspector of the browser.
- **Programs in a terminal write to the clipboard** turns OSC 52 writes off or on for this browser. As in Herdr, a write also counts with a cut buffer (`0` to `7`) as its target, and one without a text empties the clipboard.
- A line end of Windows (CRLF) is one Enter in a paste without brackets. Before, it was two.
- Of a drop with files and folders the files are sent. Before, nothing was.
