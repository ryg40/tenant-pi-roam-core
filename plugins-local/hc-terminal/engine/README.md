# The terminal engine

This page says where the files of this folder come from, what we changed, and how you copy them again.

The files draw the terminal into the page and read the keys, the mouse, and fingers. They are copies from Pi Roam v1.11.0, `apps/roam/plugins/terminals/`, because another plugin cannot import them there. `../key-row.tsx` is also from there, with a key for Shift+Tab, and with `disabled` for a terminal that still connects.

`ghostty.ts` binds libghostty-vt (`vendor/ghostty/`, version 1.0.1, MIT). [Its README](vendor/ghostty/README.md) has the origin and the checksum.

## Files of our own

These files are not in Pi Roam v1.11.0. In this repository, `apps/roam/plugins/terminals/` has the three files for the selection too, as a change of this fork.

| File | What it does |
| --- | --- |
| `page-look.ts` | Keeps the palette and the cell of a font until the look of the page changes |
| `typed-guess.ts`, `typed-guess-cells.ts` | Decide which typed letters show at once, and what Enter hides |
| `draw-pace.ts` | Draws less often in a flood that nobody touches |
| `row-sheet.ts` | Holds the style rules of what is drawn. They are in a shadow root, so the browser does not match each piece of text against the rules of the page |
| `vt-selection.ts` | Binds the selection of Ghostty and its gesture |
| `selection-input.ts` | Selects with the mouse |
| `browser-selection.ts` | Takes over what a finger selected in the browser |

The three files for the selection take the place of `selection-hold.ts`, which is gone here.

## Files that we changed

| File | Change |
| --- | --- |
| `ghostty.ts` | Formats a selection alone (`text`). Types CRLF as one Enter in a paste without brackets |
| `row-drawing.ts` | Draws the selected cells |
| `screen.ts` | Draws into a shadow root (`root`), with the selected cells and the guesses (`drawGuess`). Tells the cells of a place in the document (`cellsOf`). Takes its cell from `page-look.ts`, and writes only a new one |
| `terminal.module.css` | Has no rules of the rows, and wraps no line in the field |
| `terminal-theme.ts` | Measures a color in that shadow root |
| `ghostty-module.ts` | Says in its head that the page of an owner starts the load |
| `keyboard-input.ts` | Drops repeats of a held key that was pressed outside the terminal or with other modifiers (`#pressed`, `#strayRepeat`, `sameControls`). Classifies typed input (`TypedMeta`, `onCompose`). Holds Ctrl+V until the browser's paste tells whether there is a picture, or on Windows a text (`#pasteKey`, `readsClipboard`). Gives Cmd+C and Ctrl+Shift+C without a selection to the program. Writes the primary selection of Linux (`offerPrimary`) |
| `pointer-input.ts` | Reads the mouse modes of the program through `shownVt()`, so waiting output draws first. Tells a program no moves of a mouse that selects. Calls `scrolled()` after `vt.scroll(rows)`, so nothing draws twice. Opens the menu of the page for the right button (`menu`). Leaves the middle button on Linux to the paste of the browser |
| `output-pump.ts` | Parses in slices of 4 KiB, and a small live chunk at once when nothing else waits. Tells where each parse ran (`frame` or `layout`). Has a ready mark (`mark`), `pending`, and `flush()`. Passes on `marked` at its place in the output. Uses a slower timer while hidden. On return, it parses at once until 50 ms are over, and finishes the current slice (`hide`, `show`). Keeps `gate` and `echoKey` of each chunk |

## Code that we left out

Nothing here calls this code of upstream:

- **`ghostty.ts`:** the title that a program sets (`title`, because `hc` sends the title), the screen as control sequences (`snapshot`, `FORMAT_VT`, `VT_EXTRAS`), and two callbacks for the terminal of a server. These are the answers to the program and light or dark (`onReply`, `colorScheme`, the map of terminals, the result of `callback`).
- **`screen.ts`:** `cellsFor`.
- **`terminal-theme.ts`:** `schemeOf` and `channels`.

## Copy the files again

Do this after a sync with upstream.

1. Compare the folders, from the root of the repository. For a file of our own, `cmp` can say that the other one is not there.

	```sh
	for f in $(git ls-files plugins-local/hc-terminal/engine | sed 's|.*/engine/||' | grep -v '^README.md'); do
	  cmp "apps/roam/plugins/terminals/$f" "plugins-local/hc-terminal/engine/$f"
	done
	```

2. Copy the files that upstream changed.
3. Put [our changes](#files-that-we-changed) back.
4. Take out [the code that we left out](#code-that-we-left-out), if still nothing here calls it.
