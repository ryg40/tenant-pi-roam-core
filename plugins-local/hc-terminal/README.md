# Terminal of hc

The live terminal of an hc agent (herdr-core) in a page of Pi Roam, for owners only. The page shows the terminal, and takes keys, paste, files, the mouse and touch. The plugin never starts, ends or labels a terminal. A closed page only detaches.

## Address

| Page | Address |
| --- | --- |
| Terminal of this machine | `/-/t7?app=tenant.hc-terminal.terminal` |
| Terminal of another machine | `/-/laptop/t7?app=tenant.hc-terminal.terminal` |
| Picker of live terminals | `/?app=tenant.hc-terminal.terminal` |

The address is the one of `hc ls`: `t7` or `t1k`, or `<machine>/t7`. A name of a terminal is no address, because hc can give it to another terminal later. A plugin links to it with `homePath(address.split("/"), "tenant.hc-terminal.terminal" as ViewId)` and `useLinkHref()`. Owners also have a link to the picker in the title bar.

## Size: the page and a Herdr window

hc gives a terminal one size: the size of the viewer that attached, resized, focused or typed last. When this viewer leaves, the size of a viewer that is still there comes back.

The terminal fits the page where the person is. There is no button for it.

1. A page in use, that is in a browser window with the focus, takes the size when it attaches, when it shows again, when its box changes, when its browser window gets the focus, and when the person presses or types in the terminal. A window with several terminals takes the size of each one that it shows. For one that it covers with another view or page it claims no size, also when its browser window gets the focus, when the link comes back, or when another viewer changes the size. When this one shows again, it takes the size of its view.
2. A page in the background takes no size: a hidden tab, or a browser window without the focus. This holds also when it attaches, when its box changes, and when nobody else shows the terminal. It attaches with the size that the terminal has, and draws it scaled.
3. When the person uses another viewer (a Herdr window, a second page, a phone), that viewer takes the size. The page then draws the terminal scaled down, and does not take the size back by itself, except as in 7. The next use of the page takes it, as in 1. So each use changes the size one time at most, and two open viewers never fight. The page sends its size also when it believes that the terminal has it, because the news of another size can be late: for the first key or press after each new size, each change of the focus and each pause of 1 second, not for each key.
4. After another viewer took the size, a change of the box alone takes nothing, until the person did something in the page (a key, a press, a change of the browser window).
5. The mouse that only moves over the terminal takes no size, also when the program gets its moves.
6. A hidden tab detaches all terminals, shown and kept, at once. When one was the last viewer, hc gives the terminal the size that it had before.
7. A size of another viewer that comes at most 3 seconds after a key or a press on the page counts as the answer of that viewer to this use, not as a person there. The page takes the size back when no other size came for 0.4 seconds. This holds for each terminal that the page shows.

Rule 7 is for a Herdr window that nobody uses. It shows the same layout, so after a split, a close or a drag on the page it attaches to the new terminal, or resizes the others, by itself. hc 0.1.22 gives the terminal the size of a viewer that only attaches. Measured with a stand-in for the Herdr window, its last size came up to 0.4 seconds after the key. It can send two sizes for one change: a guess, and then the one that fits. They may be 0.3 seconds apart, and the terminal still fits the page within one second.

- The page takes the size back one time for all that the person did so far, and a second time only after they did something more. A repeat of a held key is no new use, also in this terminal: the program gets the key, and the size stays. After a second use during the 0.4 seconds the page waits 0.4 seconds from that use, one time only, and this use still counts for a size that comes later. So two pages, or a page and a Herdr window, come to rest after the last use.
- It takes nothing back when its window has or gets no focus, and never on a device whose main pointer is a finger.
- When somebody uses another device within these 3 seconds, the page takes the size back one time. The next key there gives it back.
- When a split takes longer than 3 seconds, the text can stay small until the next use of the page.

The size counts the cells of the terminal's font. On the first visit the browser still loads this font: the terminal connects meanwhile without a size of its own, and takes its size when the font is there, after 1 second at most. A switch to another terminal and back does not end this wait. When the font comes later, or the zoom or the text size of the page changes, the terminal corrects its size. Without the font it uses the one of the system.

A box smaller than 10 columns or 3 rows shows the terminal scaled down.

## Keys

- Keys go through the encoder of Ghostty, so a program that asks for the Kitty keyboard codes gets them (Shift+Enter, Ctrl+Enter, Esc). Paste is bracketed when the program asks for it.
- Copy: ending a selection with the mouse copies the selected output (wrapped lines joined, with Shift when the program uses the mouse) and shows **Copied** over the screen for about a second without moving the terminal. A click, a blank or empty selection and the 15 s end of the hold do not touch the clipboard. On a touch screen the browser's own menu stays as it is. The command **Copy selected terminal text** turns copying on selection off or on for this browser. **Copy** over the screen, Cmd+C and Ctrl+Insert still copy; Ctrl+Shift+C works only where the browser gives it to the page.
- Clipboard writes from a program (OSC 52): live output of the focused terminal on a visible page writes up to 1 MB of UTF-8 text to the clipboard with the same **Copied** sign. Writes from another terminal, on a hidden page, or larger than 1 MB are not copied and show a short line saying why. Reads (`?`) are never answered. Invalid text and replayed output (a new connection, a kept terminal that shows again) do not write to the clipboard.
- When the browser refuses a clipboard write, a strip says so and offers **Copy** to copy the text in its own press.
- Paste: Ctrl+Shift+V, Shift+Insert, Cmd+V on a Mac, or Paste in the key row of a touch screen. A copied picture or file works too (see "Files"). Ctrl+V goes to the program, as in other terminals.
- A browser keeps some keys for itself, so no program gets them here: for example Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+Tab and Ctrl+PageUp.
- A held key repeats only in the terminal where you pressed it, and only while Alt, Ctrl, Cmd and Shift stay as they were. For a plain character Shift may change. When you hold Enter on a link or a button that opens a terminal, or Alt comes up first from a key of the page, the program gets none of the repeats. When Shift comes up first from Shift+Enter, the repeats end.
- On a touch screen a row under the terminal has Ctrl, Alt, Esc, Tab, Shift+Tab, Paste and the arrows. It shows as soon as the terminal connects, so the terminal gets its size one time. Its keys are off until the terminal takes input.

## Links

Hold Ctrl, Shift or Cmd and point at a link: it gets a line, and a strip shows its real target. A click then opens it in a new tab. Alt never opens a link. On a still pointer, Shift alone waits about 0.3 s with no other key before showing the link, so typing capitals flashes nothing; moving the pointer with Shift held shows it at once. A Shift drag still selects and copies without opening anything, and a Shift click opens only when the pointer stays in place and no text is selected. On a Mac, Ctrl+click opens the link once without the browser's context menu when the press started on a shown link; without a link the menu opens as before. When one of two held keys comes up, the link stays while the other is held; another key or a lost focus hides it. On a touch screen, hold a finger on the link, then press **Open** in the strip. A click opens only what the strip showed before the click. Without a key each click goes to the program as before.

| Link | Opens |
| --- | --- |
| A web address in the text, also over a line end | Only `http` and `https` |
| A link that a program marks (OSC 8) | Only `http` and `https`, and not when its text is an address of another host |
| A file or folder of the terminal's folder, also as `src/a.ts:12` or `file:` | The page of `tenant.hc-files` |

- A target does not open when it has control characters, or a user name before the host (`https://bank.example@evil.example`). The strip then says why.
- The text of an OSC 8 link counts as an address of another host when it has one with a scheme (`see https://bank.example`), or when the whole text is a host or an address (`bank.example/login`). The name of a file, a version that is in the target, and a sentence with a dotted name open. The strip shows the real target in each case.
- A line that the terminal wrapped goes on in the next one. A program can also break a long address itself. Then the parts count as one address when each part is alone in its line and at least two full lines end at the same column. An address that a program broke into one full line and a rest opens only up to the line end: the next word could be another one.
- An address longer than 4096 characters does not open.
- While a selection holds the rows, there is no link: the terminal can have newer text than the screen. Otherwise, showing a link draws waiting output first so the rows match what is read, and a press opens the link that is shown.
- A file opens only when it is inside the Git repository of the terminal's folder, or inside that folder when there is no repository. Links of the file system that lead out of it do not open. Without `tenant.hc-files`, and for a terminal of another machine, a file name is no link.
- hc 0.1.22 does not keep the targets of OSC 8 links in the screen that it sends to a new viewer. After the page attaches again, such a link works only in output that comes later.

## Files

Paste a picture, or drop files on the page. The server hands each one to hc (`terminal.put`). hc stores it on the machine of the terminal, also when this is another machine, in a folder that goes with the terminal. The page then types the paths, quoted for a shell, with a space after them and without Enter. The strip says how it went.

- At most 10 files at a time, 8 MB each. No folders and no empty files.
- Only an owner can send a file, from a browser with a sign-in.
- The name keeps letters, digits, spaces and ``._+=@%,()-``. Every other character, and a dash at the start, becomes `_`. A path with a control character is never typed.
- What you type during an upload waits, and the program gets it behind the paths. It is the same while the browser reads the clipboard for Paste. The strip says so, for the clipboard after half a second. **Cancel** in the strip ends the wait: nothing of it is typed, and the terminal takes no input until you choose it again. A read of the clipboard ends so by itself after 30 seconds.
- When a file fails, is refused or is too large, the paths that are there are typed, nothing behind them is, and the terminal takes no input until you choose it again: a command that waits for a path must not run without it. A refused read of the clipboard counts too.
- Files that come during an upload are not stored. The strip says so; send them again. After the paths of the upload, the terminal takes no input until you choose it again.
- A lost link and a hidden tab cancel the upload, and no further file goes. When a file was stored and its path is not typed, the strip shows the path instead.
- When a paste has text and a file, the text is typed.

## Inside another page

A page that shows several terminals side by side, as `tenant.hc-window` does, puts each one into an element with `data-hc-pane`. That element owns the keyboard. Inside it:

- The terminal takes no focus by itself. When the element itself has the focus as the terminal starts, the terminal's field gets it.
- A key that is pressed while nothing has the focus is not typed. Only the copy keys work then, for the terminal with the selection.
- A key of a command of the page goes to the command and not to the program.
- The line with the link to all terminals, the address and the title has the mark `data-hc-terminal-head`, so that the page around it can hide it with CSS. Nothing else is in this line: Copy and the notices are outside it.
- The element with `data-hc-pane` may also carry `data-hc-created` (hc's `created_ms`), so a new terminal at the same address does not reuse a kept one from an earlier start.

A terminal that is alone on its page does none of this: it takes the focus, and the program gets each key that the terminal can send.

## The waiting connection

While its tab is visible, the page of an owner keeps one signed-in connection to Pi that has no terminal yet. The next terminal that is not kept takes it, names its address once, and opens in one trip to Pi instead of three. The page then opens another one. It also loads the file of the terminal engine before the first terminal shows. Someone who is not an owner loads neither.

It is not always there: the server closes it after 2 minutes without use, and the page opens the next one only at a press or a key. One sign-in can have 4 of them. When two terminals open at once, one of them gets it. Without it a terminal opens as before, with an address and a connection of its own.

## Kept terminals

Up to 10 recently shown live terminals stay attached in memory when the person switches to another terminal on the same page, so coming back opens them at once without an old dimmed screen.

- Terminals shown side by side in a split are mounted and do not count toward the 10. Over the limit, the kept terminal unused for the longest time detaches first.
- A kept terminal is removed from the document: it takes no keys, claims no size in hc (so another viewer keeps its size), draws no rows while hidden, and clears link and selection state. When it shows again, queued output up to the return mark is parsed and drawn before the first paint (up to 50 ms synchronously, letting one slice that crosses 50 ms finish; larger backlogs finish in normal animation frames while showing as connecting with no keys) and its size is claimed once after the mark and layout settle. If the link is no longer fresh after the return parse, the kept session stops and the view connects anew.
- While hidden, output is parsed on a slow timer in small slices so a terminal with endless output does not slow down the one that shows.
- A kept terminal detaches at once when its link drops, its program ends, a new terminal takes the same address (compared by `created_ms` and `data-hc-created`), the person signs out or loses the right, the browser tab hides, or the person leaves the page. Each incoming `screen` is also checked against the expected and earlier `created_ms`: a mismatch ends the session as `gone` and takes no input until the person chooses the new terminal. A terminal with an upload or clipboard read under way is detached instead of kept.

## A lost link

The page says which link is lost, dims the old screen, and drops every key until a new link shows a fresh screen. Nothing typed in that time is sent later.

**When a part of what you typed may be missing, the terminal takes no more input until you choose it again**, also when the link is back. Without this rule, the start of a line would be lost, and its rest with Enter would run as another command. A notice says that the typed text may not have arrived. Press in the terminal to go on, and look at its input line first: a part of the line can stand there.

No key has a receipt. Pi has one proof: hc reads a connection in order, so its answer to a question proves that it has all input from before the question. Pi asks 0.5 s after each answer. This was tried with hc 0.1.22, also for a terminal of another machine: the question goes to that machine behind the input, on the same way. For the rest the page is careful: sometimes you press once although nothing is missing. The terminal stops the input in these cases:

| Case | Why |
| --- | --- |
| You type, paste or drop something while the link is lost | It goes nowhere |
| A link is lost at most 8.5 s after you typed, by whatever cause | The text can have been on its way |
| A link is lost at any time, and Pi has no proof for typed input | The way to hc can stand still for long while its output goes on |
| The server drops typed input | It came too late, or it was for an older link. The server itself then drops all that follows until the page says that you chose the terminal again, because the page hears of it too late |
| A file or a read of the clipboard is under way when the link is lost or the tab is hidden, or it fails, or you cancel it | Its text does not come |
| You leave the tab shortly after you typed, and Pi does not answer within 3 s that all input arrived | The text can have been on its way |

The 8.5 s are the longest time in which a dead link takes input and the page does not know it yet: 3 s on the way to Pi, 1.5 s until Pi sees that hc is silent, 3 s for the news to come back, and 1 s as a margin (`FRESH_MS`).

- Input is a key, a paste, a dropped file or a key of the key row. The mouse and its wheel are none: they stop nothing when they are lost.
- To choose the terminal is a press in it, or anything else that gives its field the focus: `Tab`, or a move of the page around it (`tenant.hc-window`).
- A loss without any input in these 8.5 s changes nothing: type on when the link is back.
- This holds too before the first screen shows, after the tab was hidden, and after a change of another plugin. Only a reload of the page or a change of this plugin forgets it.
- Inside another page, the field sends the event `hc-terminal-cut-off`, so that the page can take the keyboard away from this terminal. The page of the terminal has the mark `data-hc-terminal-cut-off` as long as it takes no input. This mark and `data-hc-terminal-state` change in the same moment as the terminal itself: with the state `live` and without a cut-off it takes keys.
- A page that slept for more than 3 s, as in a laptop that was closed, counts its link as lost from the last sign of life before the sleep.
- One case is not seen: the way to Pi alone stands still, its answers come on, and more than 8.5 s after you typed the connection ends or you hide the tab.

| Link | Noticed by | At the latest after |
| --- | --- | --- |
| Page to Pi | the end of the socket, or no beat of the server (one each second) | 3 s |
| Pi to hc | the end of the connection, or 1 s of silence while an answer is due | 1.5 s |
| hc to a machine | the same question, which hc hands on to the machine | 1.5 s |

**What you typed in the last seconds before the loss can still run when the link is back.** A connection can freeze without an end, for example when a laptop sleeps. What is typed before the page notices it is already on its way:

- On the way from the page to Pi: Pi drops it when it is older than 3 s, or when it was typed on the screen of an older link. The terminal then takes no more input, as above, also not what is right behind it.
- On the way from Pi to the program: hc holds it with no limit of time and takes nothing back. It runs when the freeze ends, also hours later.

The limit of 1 s keeps the second case short. It is also longer than a home or phone network needs to repeat one lost packet: its round trip of up to 0.25 s, and a wait of about 0.5 s. With a limit of 0.5 s such a network would often show a loss. Two losses for one question do show as a lost link. Output counts as a sign of life, so a flood on a slow network is no loss.

## Output

The page acknowledges what it has parsed (including visible deferred flood frames and hidden kept terminals), and the server gives hc exactly this as credit. hc sends at most 256 KiB ahead. To a page whose parsing is slower than the program, hc sends a fresh paint of the screen in place of what it missed. So a page can miss lines of a flood in its history, and no queue grows.

When the terminal is visible and its output queue is empty, a live chunk up to 4 KiB parses on the next microtask once at least 12 ms have passed since the last microtask parse; larger or closely spaced chunks parse in animation frames (up to 8 ms per frame). The first output after a pause or Enter draws as soon as it is parsed instead of waiting for flood pacing. During a sustained idle flood, parsing and acknowledgements continue without waiting for paced redraws (though hc can still send a fresh paint if parsing falls behind its 256 KiB window), while the page paces screen redraws to about 6.7 times a second (150 ms) and the server batches flood chunks on a 10 ms timer, flushing once the buffered bytes reach 16 KiB after appending a chunk (so a larger chunk flushes at once). Keys, paste, files, mouse reports and hc's `blocked` state bypass server holding; local scrolling, clicks that do not send mouse reports, and selection stay on the page. Selection intentionally holds the rows frozen; keys, scrolls and clicks wake page redraws, and hovering a link or sending a mouse report draws waiting output first unless a selection holds the rows. When hc reports `blocked` (polled every 0.5 s), the server flushes held output and stops holding, and the page flushes one parse slice and draws waiting output at once unless a selection holds the rows. When a flood stops without a known `blocked` state and no selection holds the rows, the server flushes held bytes when its 10 ms timer fires and the page draws waiting output once parsing finishes and 30 ms of quiet time have passed since the last bytes arrived on the page (plus any server timer, network, parsing, and browser paint time, which can be longer under load). Output already parsed when the program ends draws at once unless a selection holds the rows. On a valid live screen, a key leaves the page before any deferred redraw and leaves the server before held output is flushed.

The page shows up to 2,000 lines of history from before it attached, and keeps 10,000 lines. A full-screen program has no history; there the wheel goes to the program.

## Where it differs from the documents of hc 0.1.22

- `size_control`, which the source of Herdr's client uses, is not a feature of this hc. The plugin does not use it.
- "Back after a dropped line: sets the size only once active again" (`resumed`): with no other viewer the size changes at once. A viewer that only attached so, and did nothing after it, loses the size to the next one that attaches so. The page attaches so each time: with its box when it is in use, and it then sends its size also when the terminal has it already, because only then does it hold it. A page that is not in use attaches with the size that `terminal.get` gives, so nothing changes.
- Only a viewer with `observe` hears of a size in its place in the output. So the plugin opens two attachments: one that watches, and one that types and gets no credit. Both go out at once. The page gets a line only when both answers name the same start of the terminal (`created_ms`). With an hc that names none, no terminal opens: the page says that it cannot read the answer of hc, and asks again after a second each time. An opening ends as lost when both answers are not there 10 seconds after the hello of hc, or when hc closes one of the two for another reason than the end of the program. Until both are there, the plugin holds at most 1 MB; output counts with its bytes (hc sends at most 256 KiB of it) and each change of the size with 256 bytes. It also ends when the page closes.
- hc answers the questions of a program itself, except one: the report of the size inside the input (mode 2048, which Neovim uses). It says that it has this mode, and leaves the report to the viewer whose size the terminal has. The plugin sends it as `AUTOMATIC_INPUT`.
- When a machine goes away, hc does not close the stream of its terminal and sends nothing. The plugin asks `terminal.get` for that (see "A lost link").

## Measuring the speed

It is off at first. The command "Measure the speed of the terminals" in the search turns it on and off, for owners and for this browser only. While it is on, each switch to a terminal adds one line of numbers and listed words to `tenant.hc-terminal/speed/<day>.jsonl` in the data folder of the Pi, and `speed-record.ts` says what each field is. The first line of a new day deletes the files that are older than 14 days, so the last files stay after you turn it off: delete the folder then.

Turn it off in each browser before you go back to a version of the plugin without it. A server of that version refuses the first message of a page that still measures, and the terminal stays at "connecting".

## Configuration

None. The plugin finds the core as hc does: `HC_SOCKET`, else `HC_SESSION` and `XDG_RUNTIME_DIR` of the Pi's own environment. It never starts a core.

On macOS without `XDG_RUNTIME_DIR` the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule for a system without a runtime folder. It was not tried on a Mac: when the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## Develop

`engine/` holds copies of files of Pi Roam (`engine/README.md`). There is no runtime dependency besides libghostty-vt in it (MIT).

Work in a scaffold of `pi-roam plugin new`, with these files copied over it. The `biome.json` of the scaffold stays there, because a second root configuration stops the Biome of this repository.

```sh
npm run format && npm run check && npm test
```

The tests use a stand-in core on a socket of their own, never a real one.
