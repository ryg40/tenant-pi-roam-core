# The terminal engine

These files are copies from Pi Roam v1.11.0, `apps/roam/plugins/terminals/`: another plugin cannot import them there. Only `keyboard-input.ts` has a change: it drops the repeats of a held key that was pressed outside the terminal or with other modifiers (`#pressed`, `#strayRepeat`, `sameControls`). `ghostty.ts` binds libghostty-vt (`vendor/ghostty/`, version 1.0.1, MIT, see its README for the origin and the checksum). The other files draw the terminal into the page and read the keys, the mouse and fingers.

`../key-row.tsx` is also from there, with a key for Shift+Tab, and with `disabled` for a terminal that still connects.

After an upstream sync, compare the folder, copy it again, and put the change of `keyboard-input.ts` back:

```sh
for f in $(git ls-files plugins-local/hc-terminal/engine | sed 's|.*/engine/||' | grep -v '^README.md'); do
  cmp "apps/roam/plugins/terminals/$f" "plugins-local/hc-terminal/engine/$f"
done
```
