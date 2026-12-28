# The terminal engine

These files are copies from Pi Roam v1.11.0, `apps/roam/plugins/terminals/`: another plugin cannot import them there. `page-look.ts` and `draw-pace.ts` are not from there: `page-look.ts` keeps the palette and the cell of a font, measured once, until the look of the page changes, and `draw-pace.ts` paces DOM redraws during sustained idle floods while parsing continues. Five files have local changes: `screen.ts` takes its cell from `page-look.ts` and writes it only when it is another one, `ghostty-module.ts` says in its head that the page of an owner starts the load, `keyboard-input.ts` drops repeats of a held key pressed outside the terminal or with other modifiers (`#pressed`, `#strayRepeat`, `sameControls`), `pointer-input.ts` reads mouse-tracking and alternate-scroll state through `shownVt()` so waiting output draws first unless a selection holds the rows and calls `scrolled()` after `vt.scroll(rows)` to avoid drawing twice, and `output-pump.ts` tracks a ready mark, parses in 4 KiB slices, parses a small live chunk on the next microtask when visible and idle (falling back to animation frames within 12 ms so bursts stay batched) while reporting each parse's origin (`frame` or `layout`), exposes `pending` and `flush()` for flood settling and blocked prompts, switches to a slower timer while hidden, spends up to 50 ms synchronously on return (one slice that crosses 50 ms finishes before stopping; `mark`, `hide`, `show`), and preserves per-chunk `gate` and `echoKey` tags across coalescing. `ghostty.ts` binds libghostty-vt (`vendor/ghostty/`, version 1.0.1, MIT, see its README for the origin and the checksum). The other files draw the terminal into the page and read the keys, the mouse and fingers.

`../key-row.tsx` is also from there, with a key for Shift+Tab, and with `disabled` for a terminal that still connects.

After an upstream sync, compare the folder, copy it again, and put the changes of these five files back:

```sh
for f in $(git ls-files plugins-local/hc-terminal/engine | sed 's|.*/engine/||' | grep -v '^README.md'); do
  cmp "apps/roam/plugins/terminals/$f" "plugins-local/hc-terminal/engine/$f"
done
```
