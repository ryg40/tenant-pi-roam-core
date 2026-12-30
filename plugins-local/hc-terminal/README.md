# Terminal of hc

The live terminal of an hc agent (herdr-core) in a page of Pi Roam, for owners only. The page shows the terminal, and takes keys, paste, files, the mouse and touch. The page never starts, ends or labels a terminal. A closed page only detaches.

## Address

| Page | Address |
| --- | --- |
| Terminal of this machine | `/-/t7?app=tenant.hc-terminal.terminal` |
| Terminal of another machine | `/-/laptop/t7?app=tenant.hc-terminal.terminal` |
| Picker of live terminals | `/?app=tenant.hc-terminal.terminal` |

The address is the one of `hc ls`: `t7` or `t1k`, or `<machine>/t7`. A name of a terminal is no address, because hc can give it to another terminal later. A plugin links to it with `homePath(address.split("/"), "tenant.hc-terminal.terminal" as ViewId)` and `useLinkHref()`. Owners also have a link to the picker in the title bar.

## Below a project chat

**Terminal** opens the agent's terminal first, then lists the live shells of the same space and computer. At a handoff the agent tab changes, but a shell you chose stays open. When the agent ends in a shell, that tab stays on its shell. On a desktop you can type after opening **Terminal**, choosing a tab or starting a shell. A drawer that opens with the page takes no focus. **+** asks `tenant.hc-start` for a shell in the agent's current folder, or the first shell's folder without an agent. Without that plugin or a live terminal there is no **+**. **Add to message** puts selected output in the draft of that agent's chat through `tenant.hc-chat`, without sending. Without that plugin or a live agent in the project, there is no such button.

Drag the line above the tabs or use the Up and Down keys on it. A shell fits the drawer. For the agent the drawer asks hc for at least 24 rows so the chat can read a question. A short drawer shows the last lines of text at full size; pull it up to see more. The browser remembers the height and which projects had the terminal open. On a phone the terminal takes the whole area below the header. Hiding it or switching tabs disconnects the viewer, not the program. No drawer tab stays attached in the background.

Place `drawer` after the chat in a full-height flex column. Give it the space id (including the computer for a remote space), the live agent if any, and the live shells of that space and computer: `{ space: string; agent?: { address: string; created: number }; shells: readonly { address: string; created: number; name: string }[] }`. Keep the last agent and shells while the live list is missing or shows no terminals from the agent's remote computer. Otherwise, omit the agent when it ends.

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

Rule 7 is for a Herdr window that nobody uses. It shows the same layout, so after a split, a close or a drag on the page it attaches to the new terminal, or resizes the others, by itself. hc 0.1.24 gives the terminal the size of a viewer that only attaches. Measured with a stand-in for the Herdr window, its last size came up to 0.4 seconds after the key. It can send two sizes for one change: a guess, and then the one that fits. They may be 0.3 seconds apart, and the terminal still fits the page within one second.

- The page takes the size back one time for all that the person did so far, and a second time only after they did something more. A repeat of a held key is no new use, also in this terminal: the program gets the key, and the size stays. After a second use during the 0.4 seconds the page waits 0.4 seconds from that use, one time only, and this use still counts for a size that comes later. So two pages, or a page and a Herdr window, come to rest after the last use.
- It takes nothing back when its window has or gets no focus, and never on a device whose main pointer is a finger.
- When somebody uses another device within these 3 seconds, the page takes the size back one time. The next key there gives it back.
- When a split takes longer than 3 seconds, the text can stay small until the next use of the page.

The size counts the cells of the terminal's font. On the first visit the browser still loads this font: the terminal connects meanwhile without a size of its own, and takes its size when the font is there, after 1 second at most. A switch to another terminal and back does not end this wait. When the font comes later, or the zoom or the text size of the page changes, the terminal corrects its size. Without the font it uses the one of the system.

A box smaller than 10 columns or 3 rows shows the terminal scaled down.

## Keys

- Keys go through the encoder of Ghostty, so a program that asks for the Kitty keyboard codes gets them (Shift+Enter, Ctrl+Enter, Esc). Paste is bracketed when the program asks for it.
- Local echo (`Show typed text at once`, on by default for this browser): on slow links (at least 20 ms echo time), typed letters and Backspace show at once in a visual-only layer while bytes travel. A Backspace that takes a letter from the row above waits for the program. Local echo runs inside the bordered input box of a known agent that is not `blocked`, and at the prompt of a shell that marks it (see "In a shell"), not in another program that can hide a password. Nothing shows until a visible character of the line came back that is no mask such as `*`, and again after a pause of more than 1 second between two keys.
  - **When the page does not know the text of the box** (after a paste, a composition, an arrow, Tab, a control key, Enter, a time limit, a change of the status or the size, a new link, or the return of a hidden page), it asks the server for a mark, and typed letters wait for the program. The server answers when the program had 150 ms for all input before it, behind its output. Then the guesses go on, after Enter too: the next line starts about 0.2 seconds and one trip after it.
  - Plain Enter covers a line of one row while the agent takes it, when no menu is open and the line has no `/` at its start, no `@` and no `\` at its end. It covers nothing while the answer to a Backspace that emptied the line is still to come.
  - **In a shell** typed letters and Backspace show at once when the shell prints the mark `OSC 133;B` at the end of its prompt. Add one line to its settings, behind the line that sets the prompt, and start a new shell. Some prompts and other terminals print the mark already; twice is fine. The shell must also have bracketed paste on, as bash from 5.1 and zsh have by default.

    ```sh
    PS1+='\[\e]133;B\a\]'        # bash: ~/.bashrc
    PS1+=$'%{\e]133;B\a%}'       # zsh: ~/.zshrc
    ```

    The first letter of a line always waits for the shell. Enter ends this until the next prompt; Tab, an arrow, another control key, a composition and a paste do too. After a new link or the return of a hidden page it starts with the next prompt: a mark counts only in live output. Nothing shows on the alternate screen, in the last column, or while the shell draws something behind the cursor (a grey suggestion, a prompt at the right edge). At Enter, letters that are not back yet go away for one trip. A prompt tool that sets `PS1` again before each prompt drops the added line.
  - **Accepted limit in a shell:** a shell can ask a hidden question by itself, without a key press, for example from a trap of zsh. When it does so in the middle of a line, letters typed at most 1 second after the key before them can show on this page, for at most 1 second. The same can happen when a raw log with the mark and the paste mode in it is printed, and letters are typed ahead of a question without a text.
  - **Accepted limit:** when an agent is killed by force, its box and its cursor stay on the screen. When a program then asks for a password, letters typed at most 1 second after the key before them can show on this page, for at most 1 second. The pause counts from the last key, not from the last answer. It is the same for an agent that keeps its box drawn while it takes hidden input itself.
  - **Two devices on one terminal:** while the terminal has the size of another viewer, typed letters wait for the program. Accepted limit: two viewers with the same size are not told apart, so the late answer to a key from the other one can count for a key from here.
  - **Open by design:** a program that answers later than 150 ms after it got the input, and ends in the same moment. Its late answer can then count for a new key.
  - Turning **Show typed text at once** off stops local echo and removes its layer at once in this tab; other tabs follow after a reload.
- Select: a drag with the mouse selects, a double click takes a word, a triple click a line with its wrapped rows, and Shift and a click moves the end of what is selected. While a program uses the mouse, hold Shift. A drag over the upper or lower edge scrolls and goes on through the whole history. Cmd+A on a Mac, or Select All in the Edit menu of the Mac app, selects the screen and its history. Elsewhere no key does so, as in the Herdr app. In a browser on a Mac use Cmd+A: Chromium does not tell the page of its own menu entry Select All while the field is empty. The terminal engine holds the selection, as in the Herdr app: output goes on, and the selection follows its text, with no time limit. Typing, a key that copied it, a click without Shift and a click that the program takes end it; a paste, the wheel and Copy in the menu do not. The keyboard stays in the terminal.
- Copy: the end of a selection with the mouse copies it and shows **Copied** over the screen for about a second without moving the terminal. The text is what the program wrote: wrapped lines joined, blanks at the end of a line cut, block and line characters too. A click and a selection of blanks do not touch the clipboard, and nor does "select all". The command **Copy selected terminal text** turns copying on selection off or on for this browser. Cmd+C, Ctrl+Insert, Ctrl+Shift+C and Copy in the menu still copy. **Copy** shows over the screen while nothing copied the selection yet: with copying on selection off, after "select all" and on a touch screen. A key that copied ends the selection, so the next press of it goes to the program. Without a selection these keys go to the program (Cmd+C only to one that asked for the Kitty keyboard codes), and Ctrl+Shift+C opens no tool of the browser. Cmd+X copies nothing: it ends the selection and goes to a program that asked for those codes. On a Mac Ctrl+Shift+C always goes to the program.
- On a touch screen a long press selects in the browser, with its handles and its menu. When output moves that text, the browser's selection ends; the terminal goes on showing it, and **Copy** over the screen copies it. A tap ends it.
- On Linux the end of a selection with the mouse, and each copy by a key, the menu or **Copy**, also write the primary selection, for the middle button here and in other programs.
- Clipboard writes from a program (OSC 52): live output of each terminal that shows on a visible page writes up to 1 MiB of UTF-8 text to the clipboard with the same **Copied** sign, also without the focus. A write on a hidden page or a larger one is not copied, and a short line says why. A terminal that another view covers writes nothing. Reads (`?`) are never answered. Invalid text and replayed output (a new connection, a kept terminal that shows again) do not write to the clipboard. The command **Programs in a terminal write to the clipboard** turns these writes off or on for this browser.
- When the browser refuses a clipboard write, a strip says so and offers **Copy** to copy the refused text in its own press, also when other text is selected.
- Paste: Ctrl+Shift+V, Shift+Insert, Cmd+V on a Mac, or Paste in the key row of a touch screen. A copied picture or file works too (see "Files"). Outside of a bracketed paste, a line end of Windows (CRLF) is one Enter.
- Ctrl+V gives the program a picture or copied files of the clipboard as Cmd+V does: they are stored on the machine of the terminal, and the path is typed. With a text, also with a picture beside it, with nothing, or when the browser refuses, Ctrl+V goes to the program as a key. On Windows it pastes a text, as in the Herdr app. On a Mac the browser gives no paste for Ctrl+V, so the page reads the clipboard itself, and waits for it 5 seconds at most. It finds a picture there, but no copied files. Chrome asks for the permission one time. Safari and the app for the Mac ask at each read, so there the page reads only while an agent runs in the terminal, and not for a shell or an editor.
- The right button opens a menu with Copy (with a selection) and Paste, also over a program that uses the mouse: the program gets no right click. In `tenant.hc-window` the menu of the view has these two. With Shift the browser shows its own menu.
- The middle button on Linux pastes the primary selection of the system. A program that uses the mouse gets the click, and Shift pastes there too. On a Mac and on Windows it pastes nothing.
- A browser keeps some keys for itself, so no program gets them here: for example Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+Tab and Ctrl+PageUp.
- A held key repeats only in the terminal where you pressed it, and only while Alt, Ctrl, Cmd and Shift stay as they were. For a plain character Shift may change. When you hold Enter on a link or a button that opens a terminal, or Alt comes up first from a key of the page, the program gets none of the repeats. When Shift comes up first from Shift+Enter, the repeats end.
- On a touch screen a row under the terminal has Ctrl, Alt, Esc, Tab, Shift+Tab, Paste and the arrows. It shows as soon as the terminal connects, so the terminal gets its size one time. Its keys are off until the terminal takes input.

## Links

Hold Ctrl, Shift or Cmd and point at a link: it gets a line, and a strip shows its real target. A click then opens it in a new tab. Alt never opens a link. On a still pointer, Shift alone waits about 0.3 s with no other key before showing the link, so typing capitals flashes nothing; moving the pointer with Shift held shows it at once. A Shift drag still selects and copies without opening anything, and a Shift click opens only when the pointer stays in place and no text is selected. On a Mac, Ctrl+click opens the link once without the browser's context menu when the press started on a shown link; without a link the menu of the terminal opens. When one of two held keys comes up, the link stays while the other is held; another key or a lost focus hides it. On a touch screen, hold a finger on the link, then press **Open** in the strip. A click opens only what the strip showed before the click. Without a key each click goes to the program as before.

| Link | Opens |
| --- | --- |
| A web address in the text, also over a line end | Only `http` and `https` |
| A link that a program marks (OSC 8) | Only `http` and `https`, and not when its text is an address of another host |
| A file or folder of the terminal's folder, also as `src/a.ts:12` or `file:` | The page of `tenant.hc-files` |

- A target does not open when it has control characters, or a user name before the host (`https://bank.example@evil.example`). The strip then says why.
- The text of an OSC 8 link counts as an address of another host when it has one with a scheme (`see https://bank.example`), or when the whole text is a host or an address (`bank.example/login`). The name of a file, a version that is in the target, and a sentence with a dotted name open. The strip shows the real target in each case.
- A line that the terminal wrapped goes on in the next one. A program can also break a long address itself. Then the parts count as one address when each part is alone in its line and at least two full lines end at the same column. An address that a program broke into one full line and a rest opens only up to the line end: the next word could be another one.
- An address longer than 4096 characters does not open.
- While the mouse selects, no link shows. Showing a link draws waiting output first so the rows match what is read, and a press opens the link that is shown.
- A file opens only when it is inside the Git repository of the terminal's folder, or inside that folder when there is no repository. Links of the file system that lead out of it do not open. Without `tenant.hc-files`, and for a terminal of another machine, a file name is no link.
- hc 0.1.24 does not keep the targets of OSC 8 links in the screen that it sends to a new viewer. After the page attaches again, such a link works only in output that comes later.

## Files

Paste a picture, or drop files on the page. The server hands each one to hc (`terminal.put`). hc stores it on the machine of the terminal, also when this is another machine, in a folder that goes with the terminal. The page then types the paths, quoted for a shell, with a space after them and without Enter. The strip says how it went.

- At most 10 files at a time, 8 MB each. No folders and no empty files. Of a drop with files and folders the files go, and the strip says that the folder does not.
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
- A key that is pressed while nothing has the focus is not typed.
- A key of a command of the page goes to the command and not to the program.
- The line with the link to all terminals, the address and the title has the mark `data-hc-terminal-head`, so that the page around it can hide it with CSS. Nothing else is in this line: Copy and the notices are outside it.
- A right click sends the event `hc-terminal-menu` from the page of the terminal, with the point and the functions `copy` and `paste` in its `detail` (`terminal-menu.tsx`). A page that cancels it shows a menu of its own with them; else the terminal shows its menu.
- The element with `data-hc-pane` may also carry `data-hc-created` (hc's `created_ms`), so a new terminal at the same address does not reuse a kept one from an earlier start.

A terminal that is alone on its page does none of this: it takes the focus, and the program gets each key that the terminal can send.

## The waiting connection

While its tab is visible, the page of an owner keeps one signed-in connection to Pi that has no terminal yet. The next terminal that is not kept takes it, names its address once, and opens in one trip to Pi instead of three. The page then opens another one. It also loads the file of the terminal engine before the first terminal shows. Someone who is not an owner loads neither.

It is not always there: the server closes it after 2 minutes without use, and the page opens the next one only at a press or a key. One sign-in can have 4 of them. When two terminals open at once, one of them gets it. Without it a terminal opens as before, with an address and a connection of its own.

## Kept terminals

Up to 10 recently shown live terminals stay attached in memory when the person switches to another terminal on the same page, so coming back opens them at once without an old dimmed screen.

- Terminals shown side by side in a split are mounted and do not count toward the 10. Over the limit, the kept terminal unused for the longest time detaches first.
- A kept terminal is removed from the document: it takes no keys, claims no size in hc (so another viewer keeps its size), draws no rows while hidden, and clears link state. Its selection stays. When it shows again, queued output up to the return mark is parsed and drawn before the first paint (up to 50 ms synchronously, letting one slice that crosses 50 ms finish; larger backlogs finish in normal animation frames while showing as connecting with no keys) and its size is claimed once after the mark and layout settle. If the link is no longer fresh after the return parse, the kept session stops and the view connects anew.
- While hidden, output is parsed on a slow timer in small slices so a terminal with endless output does not slow down the one that shows.
- A kept terminal detaches at once when its link drops, its program ends, a new terminal takes the same address (compared by `created_ms` and `data-hc-created`), the person signs out or loses the right, the browser tab hides, or the person leaves the page. Each incoming `screen` is also checked against the expected and earlier `created_ms`: a mismatch ends the session as `gone` and takes no input until the person chooses the new terminal. A terminal with an upload or clipboard read under way is detached instead of kept.

## A lost link

The page says which link is lost, dims the old screen, and drops every key until a new link shows a fresh screen. Nothing typed in that time is sent later.

**When a part of what you typed may be missing, the terminal takes no more input until you choose it again**, also when the link is back. Without this rule, the start of a line would be lost, and its rest with Enter would run as another command. A notice says that the typed text may not have arrived. Press in the terminal to go on, and look at its input line first: a part of the line can stand there.

No key has a receipt. Pi has one proof: hc reads a connection in order, so its answer to a question proves that it has all input from before the question. Pi asks each 0.5 s. Neither question waits until hc has written its list of terminals, so a busy disk does not count as a dead link: `server.status` for a terminal of this machine, `doc.get` for one of another machine. That one goes to the machine behind the input, on the same way, and its answer counts only when hc could send its output all the time: without that, hc's notice of a lost line can still wait. For the rest the page is careful: sometimes you press once although nothing is missing. The terminal stops the input in these cases:

| Case | Why |
| --- | --- |
| You type, paste or drop something while the link is lost | It goes nowhere |
| A link is lost at most 8.5 s after you typed, by whatever cause | The text can have been on its way |
| A link is lost at any time, and Pi has no proof for typed input | The way to hc can stand still for long while its output goes on |
| The server drops typed input | It came too late, or it was for an older link. The server itself then drops all that follows until the page says that you chose the terminal again, because the page hears of it too late |
| A file or a read of the clipboard is under way when the link is lost or the tab is hidden, or it fails, or you cancel it | Its text does not come |
| You leave the tab shortly after you typed, and Pi does not answer within 3 s that all input arrived | The text can have been on its way. For a terminal of another machine this is also so while it prints more than the page can draw |

The 8.5 s are the longest time in which a dead link takes input and the page does not know it yet: 3 s on the way to Pi, 1.5 s until Pi sees that hc is silent, 3 s for the news to come back, and 1 s as a margin (`FRESH_MS`).

- Input is a key, a paste, a dropped file or a key of the key row. The mouse and its wheel are none: they stop nothing when they are lost.
- To choose the terminal is a press in it, or anything else that gives its field the focus: `Tab`, or a move of the page around it (`tenant.hc-window`).
- A loss without any input in these 8.5 s changes nothing when Pi has the proof for all input before it: type on when the link is back.
- This holds too before the first screen shows, after the tab was hidden, and after a change of another plugin. Only a reload of the page or a change of this plugin forgets it.
- Inside another page, the field sends the event `hc-terminal-cut-off`, so that the page can take the keyboard away from this terminal. The page of the terminal has the mark `data-hc-terminal-cut-off` as long as it takes no input. This mark and `data-hc-terminal-state` change in the same moment as the terminal itself: with the state `live` and without a cut-off it takes keys.
- A page that slept for more than 3 s, as in a laptop that was closed, counts its link as lost from the last sign of life before the sleep.
- One case is not seen: the way to Pi alone stands still, its answers come on, and more than 8.5 s after you typed the connection ends or you hide the tab.

| Link | Noticed by | At the latest after |
| --- | --- | --- |
| Page to Pi | the end of the socket, or no beat of the server (one each second) | 3 s |
| Pi to hc | the end of the connection, or 1 s of silence while an answer is due | 1.5 s |
| hc to a machine | hc's notice of the lost line in the output, or the same question, which hc hands on to the machine | 1.5 s |

hc can have its line to a machine back within milliseconds, but what was typed in between is gone. So its notice `[line to laptop lost; reconnecting...]` ends the link, also when the terminal goes on at once. Two things stay open:

- Not seen: the notice in a terminal of less than 11 columns, and one that hc sends in two pieces.
- When an hc that runs inside a terminal of another machine shows its own notice there, it ends the link too. After recent typing you press once, although nothing is missing.

**What you typed in the last seconds before the loss can still run when the link is back.** A connection can freeze without an end, for example when a laptop sleeps. What is typed before the page notices it is already on its way:

- On the way from the page to Pi: Pi drops it when it is older than 3 s, or when it was typed on the screen of an older link. The terminal then takes no more input, as above, also not what is right behind it.
- On the way from Pi to the program: hc holds it with no limit of time and takes nothing back. It runs when the freeze ends, also hours later.

The limit of 1 s keeps the second case short. It is also longer than a home or phone network needs to repeat one lost packet: its round trip of up to 0.25 s, and a wait of about 0.5 s. With a limit of 0.5 s such a network would often show a loss. Two losses for one question do show as a lost link. Output counts as a sign of life, so a flood on a slow network is no loss.

## Output

The page acknowledges what it has parsed (including visible deferred flood frames and hidden kept terminals), and the server gives hc exactly this as credit. hc sends at most 256 KiB ahead. To a page whose parsing is slower than the program, hc sends a fresh paint of the screen in place of what it missed. So a page can miss lines of a flood in its history, and no queue grows.

When the terminal is visible and its output queue is empty, a live chunk up to 4 KiB parses on the next microtask once at least 12 ms have passed since the last microtask parse; larger or closely spaced chunks parse in animation frames (up to 8 ms per frame). The first output after a pause or Enter draws as soon as it is parsed instead of waiting for flood pacing. During a sustained idle flood, parsing and acknowledgements continue without waiting for paced redraws (though hc can still send a fresh paint if parsing falls behind its 256 KiB window), while the page paces screen redraws to about 6.7 times a second (150 ms) and the server batches flood chunks on a 10 ms timer, flushing once the buffered bytes reach 16 KiB after appending a chunk (so a larger chunk flushes at once). Keys, paste, files, mouse reports and hc's `blocked` state bypass server holding; local scrolling, clicks that do not send mouse reports, and selecting stay on the page. Keys, scrolls and clicks wake page redraws, and hovering a link, selecting or sending a mouse report draws waiting output first. When hc reports `blocked` (polled every 0.5 s), the server flushes held output and stops holding, and the page flushes one parse slice and draws waiting output at once. When a flood stops without a known `blocked` state, the server flushes held bytes when its 10 ms timer fires and the page draws waiting output once parsing finishes and 30 ms of quiet time have passed since the last bytes arrived on the page (plus any server timer, network, parsing, and browser paint time, which can be longer under load). Output already parsed when the program ends draws at once. On a valid live screen, a key leaves the page before any deferred redraw and leaves the server before held output is flushed.

The page shows up to 2,000 lines of history from before it attached, and keeps 10,000 lines. A full-screen program has no history; there the wheel goes to the program.

## Where it differs from the documents of hc 0.1.24

- `size_control`, which the source of Herdr's client uses, is not a feature of this hc. The plugin does not use it.
- "Back after a dropped line: sets the size only once active again" (`resumed`): with no other viewer the size changes at once. A viewer that only attached so, and did nothing after it, loses the size to the next one that attaches so. A page in use that knows its size takes it at attachment so the first paint fits, then confirms it after the first screen; without a size it uses `resumed` and the size from `terminal.get`.
- Only a viewer with `observe` hears of a size in its place in the output. So the plugin opens two attachments: one that watches, and one that types and gets no credit. Both go out at once. The page gets a line only when both answers name the same start of the terminal (`created_ms`). With an hc that names none, no terminal opens: the page says that it cannot read the answer of hc, and asks again after a second each time. An opening ends as lost when both answers are not there 10 seconds after the hello of hc, or when hc closes one of the two for another reason than the end of the program. Until both are there, the plugin holds at most 1 MB; output counts with its bytes (hc sends at most 256 KiB of it) and each change of the size with 256 bytes. It also ends when the page closes.
- hc answers the questions of a program itself, except one: the report of the size inside the input (mode 2048, which Neovim uses). It says that it has this mode, and leaves the report to the viewer whose size the terminal has. The plugin sends it as `AUTOMATIC_INPUT`.
- hc paints the screen and its history anew when a viewer attaches or the size changes, and each row then ends its line. So a line that was wrapped before that is copied with breaks, and a triple click takes one row of it. The Herdr app gets the same paint.
- When a machine goes away, hc does not close the stream of its terminal. It writes a notice into the output when it knows of the loss, and sends nothing before that. The plugin reads the notice and asks a question (see "A lost link").

## Measuring the speed

It is off at first. The command "Measure the speed of the terminals" in the search turns it on and off, for owners and for this browser only. While it is on, each switch to a terminal adds one line of numbers and listed words to `tenant.hc-terminal/speed/<day>.jsonl` in the data folder of the Pi, and `speed-record.ts` says what each field is. The first line of a new day deletes the files that are older than 14 days, so the last files stay after you turn it off: delete the folder then.

Turn it off in each browser before you go back to a version of the plugin without it. A server of that version refuses the first message of a page that still measures, and the terminal stays at "connecting".

## Configuration

None. The plugin finds the core as hc does: `HC_SOCKET`, else `HC_SESSION` and `XDG_RUNTIME_DIR` of the Pi's own environment. It never starts a core.

Without `XDG_RUNTIME_DIR` and without the folder `/run/user/<uid>`, as on macOS, the socket is `<state>/herdr-core/<session>/<session>.sock`, where `<state>` is `$XDG_STATE_HOME`, else `~/.local/state`. This is hc's own rule. Without `XDG_RUNTIME_DIR`, an hc that started there is found there also after `/run/user/<uid>` appeared, by its `core.lock` in that state folder. When the page says that hc does not run, set `HC_SOCKET` for the Pi's server.

## Develop

`engine/` holds copies of files of Pi Roam (`engine/README.md`). There is no runtime dependency besides libghostty-vt in it (MIT).

Work in a scaffold of `pi-roam plugin new`, with these files copied over it. The `biome.json` of the scaffold stays there, because a second root configuration stops the Biome of this repository.

```sh
npm run format && npm run check && npm test
```

The tests use a stand-in core on a socket of their own, never a real one.
