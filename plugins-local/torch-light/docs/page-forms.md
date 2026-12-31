# Page forms

For the author of a Pi Roam plugin: the attributes that give a page the cards, rows, tabs, state pills, and notices of servr.

You only mark your elements, and import nothing. The marks work while Pi Roam itself shows in a mode, light or dark, whose colors are **Torch**. That also holds on a light page of servr. Else, and without this plugin, they do nothing. So your page needs a layout that is right without them.

## Example

```tsx
<Container className={styles.page} data-tenant-page="">
	<div data-tenant-head="">
		<Heading level={1} size={4}>{t("title")}</Heading>
	</div>
	<section data-tenant-card="">
		<Heading data-tenant-section="" level={2} size={5}>
			{t("open")} <span data-tenant-count="">{open.length}</span>
		</Heading>
		<RowList data={{ "data-tenant-list": "" }}>
			{open.map((one) => (
				<ValueRow key={one.id} label={one.title} value={<span data-tenant-state="waiting">{t("waiting")}</span>} />
			))}
		</RowList>
	</section>
</Container>
```

For a list of your own, write `<ul data-tenant-list="">` with `<li><a href={path}>{name}</a></li>`.

| Look at | For |
| --- | --- |
| `hc-start`, `hc-machines` | A page with cards and rows. `hc-start` has two columns |
| `hc-files` | Tabs, a filter box, a panel with code, a page as high as the window |
| `quota` | A meter and a notice |

## The page and its parts

| Mark | Put it on | Effect |
| --- | --- | --- |
| `data-tenant-page` | The root of the page, and the `data` of a `RowSheet` or `ConfirmSheet` | The text sizes of servr. A page fills the window, a sheet does not. On a phone, the buttons of Pi, text fields, and `Dropdown` are at least 44 px high |
| `data-tenant-page="window"` | The root of a page as high as the window | The same, and an inset at the edges. You set the height and the layout |
| `data-tenant-parts` | A flex box or a grid that holds panels | 12 px between the panels. The box loses its padding, border, and greatest width |
| `data-tenant-head` | A block around the `h1`, with the counts and buttons beside it | The head card. In a grid it takes the whole width |
| `data-tenant-card` | A panel | A card with an inset of 12 px. Lists in it reach its edges |
| `data-tenant-section` | The `h2` of a section, as a direct child of the card | The strip at the top of the card |
| `data-tenant-body` | Text, code, a picture, or a block that scrolls, as a direct child of the card | It reaches the edges of the card. You set its inset |
| `data-tenant-tools` | A block around a search field and choices | The filter box |

## Marks for one element

| Mark | Put it on | Effect |
| --- | --- | --- |
| `data-tenant-count` | The count in a heading | A pill |
| `data-tenant-state` | The word for a state | A pill in a color: `waiting` (yellow, the person must act), `working` (teal), `done` (green, ended or connected), `quiet` (grey, nothing goes on) |
| `data-tenant-tabs` | The block around choices of which one counts | A track with the chosen one filled. It forms each `button` and `a` in it, so put no other one there. Chosen is the one with `aria-selected="true"`, `aria-pressed="true"`, or an `aria-current` other than `false`. For `SegmentedControl`, mark its `Root` |
| `data-tenant-empty` | The line that says that nothing is there, or `EmptyState.Root` | Small, muted text |
| `data-tenant-meter` | `Meter.Root` | A bar with a track. Write the value beside it, because the yellow of a warning is hard to see in light mode |
| `data-tenant-notice` | A block of your own | A framed notice. `data-semantic` gives the tone: `information`, `warning`, or `negative`. Put an `ErrorLine` into such a block, and draw the block only while it has a text. `Notice.Root` needs no mark |

`data-tenant-parts`, `data-tenant-meter`, and `data-tenant-notice` work only inside `data-tenant-page`.

## Lists and rows

Put `data-tenant-list` on a `ul`, on an `ol`, or into the `data` of `RowList`. The mark takes the bullets and the indent away. In a page or a sheet, it also gives each `InputRow` for text or a password a boxed field.

In a card, the list gets rows. A `data-tenant-title` in an `li` decides before its first child:

| In the list | What you get |
| --- | --- |
| A row of Pi, such as `ValueRow` or `PickRow` | A line, an inset, a bold title, and a hover. In a `form`, the title has the size of a field name |
| `RowNote`, or another `div` directly in the list | A note to the row above it |
| `RowHeading` directly before the list | The strip of a group |
| An `li` whose first child is an `a`, a `button`, or a `div` | That child looks like a row of Pi. All its text is bold. For the facts below the title, set `font: var(--semantic-typography-ui-secondary)` |
| An `li` with `data-tenant-title` on its title | A row of several elements that you lay out. The title is a direct child of the `li`, or of a block in it that is no link and no button |
| An `li` with another first child, such as a `span` | Only the line |

- For a strip with a button or a state beside the heading, put `data-tenant-section` on a block, and `data-tenant-title` on the heading in it.
- Long paths and names wrap. The label of a row of Pi stays on one line and ends with dots.
- In a row that is a grid of two elements, a state at the end takes at most half of the room. In a flex box, with an icon in the row, or with `data-tenant-title`, you set the widths.
- In a card on a phone, a row is at least 44 px high. So is a marked title that is a link or a button.

## Rules for your page

- **Your styles against the marks.** A rule with one class loses against a mark, also with `:hover` or in a media query. It wins only for the bullets and the indent of a list, for its margins except at the start and end of a card, for the display, width, height, and side inset of a row, and for the height of a marked title.
- **Controls of Pi.** Buttons, fields, notices, menus, and dialogs get their form without a mark. For a button, your own height, padding, edge, and color win. A `tertiary` button gets an edge too, except in a group where one is chosen, as an icon without text, and with an arrow at its end.
- **Distances.** Write none for this theme. A page with a head card and a block with `data-tenant-parts` set those between their direct parts. All others stay yours.
- **Content that needs a gap in a card with a section heading.** Put it into one block after the heading. The card itself has no gap.
- **A panel that scrolls.** Make the card a flex column with `min-block-size: 0`, and give its `data-tenant-body` the style `flex: 1; overflow-y: auto`.
- **A sheet.** It is drawn outside of the page. So give it its own `data-tenant-page`, and each `RowList` in it `data-tenant-list`. You cannot mark the list that a `PickRow` opens on a phone.

## Colors for your own rules

Give each of these names a fallback. Without the theme they have no value. In two places the `--tenant-*` names have none with the theme either: on a light page of servr while only **Dark colours** is **Torch**, and in [a part with the grey of Pi](develop.md#parts-with-the-grey-of-pi).

| Name | For |
| --- | --- |
| `--tenant-accent`, `--tenant-accent-ink` | The yellow accent, and the text on it |
| `--tenant-heading` | Headings |
| `--tenant-card`, `--tenant-card-shadow` | A card |
| `--torch-stage`, `--torch-line-strong` | The ground of a page, and the line of a card |
| `--torch-inset` | The inset of a card, only inside `data-tenant-card` |

```css
border-inline-start: 3px solid var(--tenant-accent, var(--semantic-color-border-information));
```
