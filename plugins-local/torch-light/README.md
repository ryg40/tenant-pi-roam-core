# Torch Light

The colors and the typeface of servr for all pages of Pi Roam, in light and in dark mode. You choose for each mode whether you want them.

[Work on the look](docs/develop.md) is for a person who changes the colors, or whose plugin has a page that must be light.

## Change the colors

Open **Preferences**. These three settings are under **Appearance**, and they count for you on all your devices:

| Setting | Choices |
| --- | --- |
| **Theme** | **System** follows your device. **Light** and **Dark** do not |
| **Light colours** | **Torch**: pale pages, white cards, dark blue headings. **Pi's own**: the light colors of Pi |
| **Dark colours** | **Torch**: dark blue pages, lighter blue cards, white headings. **Pi's own**: the dark colors of Pi |

Both start as **Torch**.

## Pages that stay light

Artifactr, Walkr, Travelr, Configuratr, Commandr, Memory, and Docsite-Internal are light, as in servr, also on a dark device. Your Pi can have only some of them. To make them dark, set **Theme** to **Dark**. This also holds without this plugin.

- They have the colors that you chose under **Light colours**. With **Pi's own**, the parts that servr itself draws still have the light colors of Torch.
- What Walkr draws follows a theme that you picked in the menu of Walkr.
- A chat in the window of `hc` follows the window.
- The large view of a picture is dark in both modes.

## Parts that stay grey

In dark mode, the left rail, the tabs, and the terminals of the window of `hc` keep the grey of Pi. So does the page of a terminal. The pane **Terminals** in Coding has the colors of the page. The page for developers has [the rule for such a part](docs/develop.md#parts-with-the-grey-of-pi).

## Typeface

With **Torch**, text and code have the typefaces of servr. The browser takes the first one of a list that your computer has, so two computers can show different ones. Terminals, and long texts in the serif typeface of Pi, keep theirs.

## Page forms

To give the page of your plugin the cards, rows, and tabs of servr, mark its elements with `data-tenant-*` attributes. [Page forms](docs/page-forms.md) lists them.
