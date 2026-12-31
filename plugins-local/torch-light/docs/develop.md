# Work on the look

For a person who changes the colors of Torch Light, or whose plugin has a page that must be light or grey: the files, and the rules to keep.

`sh plugins-local/check.sh torch-light <release>` checks and tests the plugin against a local release.

## The files

| File | Holds |
| --- | --- |
| `tokens.css` | The colors, in one block for light and one for dark, with the same names. They come from the themes `torch-light` and `torch-dark` of servr, or are derived from them |
| `chrome.css` | The ground of a page, Home, the sidebar of Coding, and the controls of Pi |
| `pages.css` | [The page forms](page-forms.md) |
| `head-script.ts`, `colours.tsx` | The attributes on `<html>`, before the first paint and while the page is open |

## The attributes on the root

| Attribute on `<html>` | Is there while | Effect |
| --- | --- | --- |
| `data-torch-light` | The page is light, and **Light colours** is **Torch** | The rules for all of Pi Roam |
| `data-torch-dark` | The page is dark, and **Dark colours** is **Torch** | The same. Never both at one time |
| `data-torch-pages` | **Light colours** is **Torch**, in both modes | Elements with `data-servr-page` have the light colors, unless **Theme** is **Dark** or they are inside `[data-hc-pane]` |
| `data-torch-start` | A load began on a page of servr, until Pi shows its first page | The empty window is light, unless **Theme** is **Dark**. The sign-in follows the device |

The browser keeps the last choices in `localStorage`, so a page starts in the right colors. The preferences are `tenant.torch-light.light-colours` and `tenant.torch-light.dark-colours`.

## Rules for a change

- **Selectors.** Use only `data-*` attributes that stay, HTML elements, and ARIA roles. Class names are generated. What has none of them gets only the tokens.
- **Both modes.** Write a rule in `chrome.css` once, and put the difference into a token.
- **Contrast in dark mode.** Keep text at 4.5:1 or more on its background. Keep the edges of fields and secondary buttons, and the focus marks, at 3:1 or more. Two exceptions are decided: a disabled button, because WCAG 1.4.3 asks nothing for it, and the edge of a pressed neutral button with 2.8:1.
- **Weight.** Keep the rules for buttons in `:where`, so that a page can change them. Give a field its colors as tokens. So a transparent field stays transparent, and an invalid one keeps its red edge.
- **The ground in light mode.** `chrome.css` paints it on the main area, and `--semantic-color-background-canvas` stays white. A part that must match the ground, such as a sticky head, needs its name in the list there. The window of `hc`, terminals, and the canvas stay white, but not a page in the panel of the window (`data-hc-beside-page`).
- **Plugins with a look of their own.** Leave `bar`, `hc-chat`, `hc-terminal`, and the unmarked parts of `hc-window` as they are.
- **The bar of the browser.** With **Torch** it is dark blue (`#1a1446`) in both modes. The browser takes the first `theme-color` tag that applies, so the tag of this plugin must stand before those of Pi.
- **Terminals.** They read the colors when `data-color-scheme` is written on `<html>`. So `colours.tsx` writes it again after each change.

## Make a page light like those of servr

1. Copy `light-page.module.css` from `plugins-local/hc-chat` into your plugin. All copies must be the same, and `scripts/plugin-contracts.test.mjs` compares them.
2. Give the root of your page the class `light` of that file and the attribute `data-servr-page`.
3. Do the same for each menu that the page opens outside of itself.
4. Add the app to `SERVR_PAGES` in `head-script.ts`, so that the empty window is light too.

## Parts with the grey of Pi

An element with `data-tenant-pi-dark` has the dark colors of Pi while the page is dark with **Torch**. Else the mark does nothing. `hc-window` and `hc-terminal` use it.

- If the element has no background of its own, set `background: var(--tenant-ground, transparent)` and `color: var(--semantic-color-text-primary)`. Behind it is the color of the page.
- A block of another plugin in such a part follows it. A menu or dialog that opens from it has the colors of the page. The typeface and the corners stay those of Torch.
- The colors are at the end of `tokens.css`, with the values of `@earendil-works/design-tokens/pi.css`. Only the ones that these parts use are there. When Pi changes one, or a part needs another one, change them there.
