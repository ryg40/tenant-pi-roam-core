# Reference

Look up keys, commands, limits, the rules for links and the clipboard, and what is stored.

## Keys

[The keys of the window of hc](../../hc-window/docs/reference.md#keys) work in its terminals and do not reach the program. Alone on its page, a terminal gives the program each key that it can send.

| Keys or mouse | What they do |
| --- | --- |
| Drag, double click, triple click | Select a text, a word, or a line with its wrapped rows. While a program uses the mouse, hold Shift |
| Shift and a click | Move the end of the selection, also on a link |
| Cmd+A on a Mac, or **Select All** in the Edit menu of the Mac app | Select the screen and its history. Elsewhere, no key does so |
| Cmd+C on a Mac, Ctrl+Shift+C elsewhere, Ctrl+Insert | Copy the selection and end it. Without a selection, the program gets the key |
| Cmd+V on a Mac, Ctrl+Shift+V elsewhere, Shift+Insert | Paste |
| Ctrl+V | [A key, a picture, or a paste](#ctrlv) |
| Right button | The menu with **Copy** and **Paste**, also over a program that uses the mouse. With Shift, the menu of the browser. The window of `hc` has [more entries](../../hc-window/docs/reference.md#menus) |
| Middle button | On Linux, paste the primary selection. A program that uses the mouse gets the click, but not with Shift. On a Mac and on Windows, it pastes nothing |
| Wheel | Scroll the history. A program that uses the mouse, or the whole screen, gets the wheel |
| Ctrl, Shift, or Cmd with the pointer on a link | [Show its target](#links) |

- A program that asks for the Kitty keyboard codes gets them, for example for Shift+Enter, Ctrl+Enter, and Esc. Only such a program gets Cmd+C and Cmd+X. Cmd+X copies nothing, and ends the selection there.
- On a Mac, the program gets Ctrl+Shift+C and Ctrl+Shift+V. The entry **Select All** in the menu of Chromium does not reach the page there.
- A paste is bracketed when the program asks for it. Otherwise, a line end of Windows (CRLF) is one Enter.

### Keys that a browser keeps

No program gets these keys: for example Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+Tab, and Ctrl+PageUp.

### Ctrl+V

| The clipboard holds | The program gets |
| --- | --- |
| A picture or copied files, without other text | [Their path](#files) |
| A text, also with a picture beside it | The key. On Windows, the text |
| Nothing, or the browser refuses | The key |

On a Mac, the page reads the clipboard itself, for at most 5 seconds. After that, the program gets the key. The page finds a picture, but no copied files. Chrome asks for the permission one time. Safari and the Mac app ask at each read, so there the page reads only while an agent runs in the terminal. A shell or an editor gets the key.

### Held keys

A held key repeats only in the terminal where you pressed it, and only while Alt, Ctrl, Cmd, and Shift stay as they were. For a plain character, Shift may change.

## Commands

Choose these in the command menu, which adds **: turn on** or **: turn off** to each name. Each choice counts for this browser.

| Command | At first |
| --- | --- |
| **Copy selected terminal text** | On |
| **Programs in a terminal write to the clipboard** | On |
| [**Show typed text at once**](typed-text.md) | On |
| [**Measure the speed of the terminals**](#the-speed-records) | Off |

## Selection and copy

- The copied text is what the program wrote. Wrapped lines are joined, and blanks at the end of a line are cut.
- `hc` paints the screen again when a viewer attaches or the size changes. A line that was wrapped before that is copied with breaks, and a triple click takes one row of it.
- The selection follows its text while output goes on. Typing, a click without Shift, a copy by a key, and a new link end it. A paste, the wheel, and **Copy** in the menu do not.
- A click, a selection of blanks, and "select all" do not write to the clipboard by themselves.
- On Linux, a selection with the mouse and each copy by a key, the menu, or **Copy** also write the primary selection.
- When the browser refuses to write, a strip offers **Copy** for the refused text.

## Programs that write to the clipboard

A program can write to the clipboard with the sequence OSC 52.

| Case | What happens |
| --- | --- |
| The terminal shows on a visible page, also without the focus | The text is copied, up to 1 MiB of UTF-8, and **Copied** shows |
| The text is larger, or the page is hidden | Nothing is copied, and a line says why |
| Another view covers the terminal | Nothing |
| The text is invalid, or its output is shown again, as after a new link | Nothing |
| The program wants to read the clipboard | It gets no answer |

## Files

| Limit | Value |
| --- | --- |
| Who can send | An owner who signed in through a browser |
| Files at one time | 10. With more, none is sent |
| Size of a file | 8 MB, and not empty. If one file breaks this rule, none is sent |
| Time for one file | 2 minutes, of which `hc` can take 1 |
| Folders | None. The files of the same drop are sent |

- `hc` puts the files into a folder that goes with the terminal.
- A name keeps letters, digits, spaces, and ``._+=@%,()-``. Each other character, and a dash at the start, becomes `_`.
- The paths are quoted for a shell. The page never types a path with a control character.
- When an upload fails, the page sends no further file, and types the paths that it has.
- Files that you drop during an upload are not stored, and what you type after that drop is lost. After the first upload, [check the input line](lost-link.md#go-on-after-a-lost-link), press in the terminal, then drop the missed files again.
- After **Cancel**, a lost link, a hidden tab, or a change to another terminal, the page types no path. The strip shows the paths that the page already has, unless you went to another terminal.
- After a cancel or a failure, `hc` can still store the file that was on its way. The page does not tell its path.
- When a paste has a text and a file, the page types the text. The names of the copied files are no such text.
- A read of the clipboard with **Paste** ends after 30 seconds.

## Links

| Link | Opens |
| --- | --- |
| A web address in the text, also over a line end | Only `http` and `https`, up to 4096 characters |
| A link that a program marks (OSC 8) | The same, but not when its text shows an address of another host |
| A file or a folder in a terminal of this machine, also as `src/a.ts:12` or `file:` | [In the page of the files](#files-that-open), with `tenant.hc-files` |

- Alt opens no link, and neither does a click without a key.
- A click opens only a target that the strip showed before the click.
- On a Mac, Ctrl and a click opens a link that shows. Elsewhere in the terminal, it opens the menu.
- While the pointer rests, Shift alone shows a link after about 0.3 seconds. A drag with Shift selects and opens nothing.
- A target with control characters, or with a user name before the host such as `https://bank.example@evil.example`, does not open.
- The text of a marked link shows a host when it has an address with a scheme, or is as a whole a host or an address. The name of a file, a version that is in the target, and a sentence with a dotted name do not count.
- A program can break a long address itself. The parts count as one address when each is alone in its line, and at least two full lines end at the same column. If the program broke it into one full line and a rest, only the first line opens.
- A marked link works only in output that came after the page attached. `hc` 0.1.24 does not send the target again.

### Files that open

The file must be in the Git repository of the terminal's folder, or in that folder when there is no repository. A link of the file system that leads out of it does not open.

## Limits

| What | Value |
| --- | --- |
| History that a page keeps | 10,000 lines |
| History from before the page attached | 2,000 lines |
| Terminals that stay attached after you go to another one on the same page | 10, and none below a chat |

When a program prints more than the page can read, `hc` sends the screen anew. The history can then miss lines.

## What is stored

This browser keeps the choices of the commands, the height of the terminal below a chat, and the projects where it is open. The Pi keeps only the speed records.

### The speed records

**Measure the speed of the terminals** writes one line for each switch to a terminal. The line has times, numbers, and words of a fixed list, and no text, title, or address of a terminal. `speed-record.ts` says what each field is. `speed-file.ts` adds the time, the load, the cores, and the free memory of the machine.

The files are `tenant.hc-terminal/speed/<day>.jsonl` in the data folder of the Pi. If you start Pi Roam with `--pi` or `--dir`, give the same option to `pi-roam paths`. Its line `data` shows the folder.

The first line of a new day deletes the files that are older than 14 days. After you turn it off, the last files stay. Delete the folder then.

Before you go back to a version without this command, turn it off in each browser. Otherwise, the terminals stay at "connecting" there.
