# Torch Light

The colours and the typeface of servr for all of Pi Roam. Both modes have teal actions and yellow accents:

- **Light mode, Torch Light:** pale pages with white cards on them, and dark blue headings.
- **Dark mode, Torch Dark:** dark blue pages, lighter blue cards and menus, and white headings.

The left rail and the terminals of `hc-window` and `hc-terminal` keep Pi's own grey in dark mode ([Parts that stay grey](#parts-that-stay-grey)). Pi's own Terminals pane takes its background and text from the page, so it changes. The chat (`hc-chat`) keeps its own dark colours, servr's Statue Dark. The plugin keeps its name from the time when it had light colours only.

The pages of `artifacts`, `configuratr`, `memory` and `servr` got a new layout together with this theme (cards, count pills, filled buttons). That layout is in those plugins, so it also shows with Pi's own colours, and without this plugin. Other pages get servr's forms from here, by marks: see [Page forms](#page-forms-pagescss).

## The pages of servr are light

Artifactr, Walkr, Travelr, Configuratr, Commandr, Memory and Docsite-Internal are light, as in servr. On a dark device they stay light while
the rest of Pi Roam is dark. They are dark only with the Theme `Dark`. One exception: a theme that you picked in Walkr's own
menu counts for what Walkr draws, whatever the Theme is. A chat in a pane of `hc-window` follows the window.

What such a page shows on a dark device with the Theme `System`:

| Light colours | Dark colours | Colours of the page |
| --- | --- | --- |
| `Torch` | either | Torch Light |
| `Pi's own` | either | Pi's own light colours on Memory and Docsite-Internal, and on the parts of the other pages that Pi draws: the ground, notices, one stored page of Artifactr. What servr draws there keeps the Torch Light that it brings itself |

The typeface, the round corners, and the form of fields and buttons follow Dark colours there, because they come from the rules
for the whole of Pi Roam.

How it works:

- Each of these plugins marks its page, and each menu that the page opens outside of itself, with `data-servr-page`. The same
  elements have the class of `light-page.module.css`, which holds Pi's own light colours. So the page is light without this
  plugin too. `tokens.css` puts Torch Light over it, by the mark.
- `light-page.module.css` is the same file in each of these plugins. When you change one, copy it to the others: a test in
  `scripts/plugin-contracts.test.mjs` compares them.
- When you open one of these pages by its own address, the empty window is light from the first moment. A page beside a
  terminal in `hc-window` becomes light when it is drawn.
- The large view of a picture, in Commandr and in Artifactr, is a dark overlay in both modes, by Elanor's design. Only the
  shade of its Close button and its edge follow the device.

## Typeface

Text has the typeface of servr, and code its fixed-width one. servr ships no font file and neither does this plugin: the browser takes the first typeface of servr's list that the computer has, so two computers can show different ones. With `Pi's own` colours the page keeps Pi's typeface. These two also keep Pi's:

- **Terminals**, because a terminal measures its cells.
- **Long texts** that a page sets in Pi's serif typeface, for example a document of `docs-canvas`.

## The page in light mode

The ground of a page is servr's pale one (`#eef5f6`). Menus, dialogs, fields and cards on it are white. Dark mode has no ground of its own, as in servr.

`chrome.css` paints the ground on the main area and leaves `--semantic-color-background-canvas` white. What a page draws above its ground with that token therefore stays white without a rule. A part that must match the ground, for example a sticky head or a fade, needs its name in the list in `chrome.css`.

These stay white: `hc-window` (but a page in its panel, `data-hc-beside-page`, has the pale ground), the pages of a terminal (`hc-terminal` and Pi's Terminals pane), the canvas, and a page that paints its whole area itself and has no stable `data-*` attribute. `hc-chat` keeps its own colours.

## The browser's own bar

A browser on a phone, and an installed page, colour their own bar as the page asks (`theme-color`). While one of the two Torch themes is active, that is the dark blue of the band (`#1a1446`), in light and dark mode. With `Pi's own` it stays Pi's grey.

Pi writes tags for this colour too, and the browser takes the first one that applies. So the head script puts a tag of its own before Pi's, and `ColoursHold` puts it back there after each change of Theme.

## Tokens (`tokens.css`) and chrome (`chrome.css`)

The rules for all of Pi Roam, and those of `pages.css`, work only while `<html>` has one of two attributes, never both:

| Attribute | When it is set |
| --- | --- |
| `data-torch-light` | the page is light, and Light colours is `Torch` |
| `data-torch-dark` | the page is dark, and Dark colours is `Torch` |

The rules for the pages of servr do not ask for these two. They work with an attribute of their own, also on a dark page:

| Attribute | When it is set | What it does |
| --- | --- | --- |
| `data-torch-pages` | Light colours is `Torch`, in light and dark | elements with `data-servr-page` get the light block, unless the Theme is `Dark` |
| `data-torch-start` | a load began on one of these pages, until Pi shows its first page | the empty window is light. It does not count on the sign-in screen |

The list of these pages is in `head-script.ts`.

Pi's Theme setting decides whether the page is light or dark; under System the device decides (`prefers-color-scheme`). `head-script.ts` sets the attribute before the first paint, and `ColoursHold` while the page is open. With `Pi's own` for the mode of the page, neither `data-torch-light` nor `data-torch-dark` is there. The rules for all of Pi Roam then do not match, so Elanor's `/tokens.css` and page plugins' `--tenant-*` fallbacks apply directly. The pages of servr are the exception: see the table above.

`tokens.css` has one block for light and one for dark, with the same names in both. The values come from servr's themes `torch-light` and `torch-dark`; those that servr does not have (hover, pressed, charts, code, senders) are derived from them. In dark mode, text has a contrast of at least 4.5:1 on the backgrounds and fills that it is meant for, and the edges of fields and of secondary buttons (also those with only an icon) and the focus marks have at least 3:1. While a neutral secondary button is pressed, its edge has 2.8:1. The file overrides Elanor's `--semantic-color-*`, `--semantic-shadow-*`, control/card corner radii (`6 px` / `8 px`), control inline padding, the typefaces `--semantic-font-family-ui` and `--semantic-font-family-code`, and the five `--tenant-*` contract properties (`--tenant-accent`, `--tenant-accent-ink`, `--tenant-heading`, `--tenant-card`, `--tenant-card-shadow`).

`chrome.css` has each rule once, for both modes: what differs is a token. Only the edge of icon buttons has a rule for dark mode alone. It styles the ground of a page, Home, the Coding sidebar and mobile drawer, the Preferences modal sidebar, menus, dialogs, fields, tabs, and buttons, targeting only stable `data-*` attributes, semantic HTML elements, and ARIA roles (no generated class names), while leaving surfaces with their own Torch styling (`bar`, `hc-chat`, `hc-window`, `hc-terminal`) untouched.

Pi's own controls have servr's form on every page, also on a page without a mark:

| Control | Form |
| --- | --- |
| Button | 12 px bold, corners 7 px, an edge of at least 3:1. A button that Pi draws as bare text (`tertiary`) has the edge too. Three kinds stay bare: one of a group where the edge says which one is chosen, one that is an icon without text (with `aria-label`), and one with an arrow at its end that unfolds something. A link in a text stays a link. Title bar, `hc-chat` and `hc-terminal` keep theirs, and so does `hc-window` outside of its marked parts and of the page in its panel |
| Small button (`density="compact"`) | servr's button in a row: 11.5 px, inset 4 px and 8 px |
| Notice | Elanor's `Notice` has the form of `data-tenant-notice` without the mark. The rule is in `pages.css`, one for both. `hc-chat` keeps its own |
| Menu, popover | corners 9 px |
| Dialog | corners 12 px, inset 14 px, title 16 px bold |
| Question before an act that deletes or ends something | a red top of 4 px. It counts for Pi's `ConfirmSheet` with a red button and for each `ConfirmPopover` |
| Tile on Home | corners 12 px and a yellow top of 4 px |

What a page decides for its own control counts:

- **Fields** get their interior and edge as tokens, which Elanor's fields draw with. A field that a page draws transparent stays so, and an invalid field keeps its red edge.
- **Buttons** get their text, corners, height, padding and edge from rules without weight (`:where`), so a page can make a button higher for touch.
- **A listbox** gets no frame, because the popup or dialog around it has one.

## Page forms (`pages.css`)

A page of a plugin gets servr's forms when it marks its elements with the attributes below. The rules are here only: a page imports nothing and copies nothing. With `Pi's own` colours, or without this plugin, the marks do nothing. One mixed case: with Light colours `Pi's own` and Dark colours `Torch`, a light page of servr on a dark device with the Theme `System` has the forms, in Pi's own light colours. So give the page a layout of its own that is right without them, as before.

`hc-start` and `hc-machines` are the examples. `hc-files` is the one for tabs, a filter box, a panel with text or code, a list in an `ol`, and a page as high as the window. `quota` is the one for a meter and a notice.

| Mark | Element | What it gives |
| --- | --- | --- |
| `data-tenant-page` | the root of the page; also the `data` of a `RowSheet` or `ConfirmSheet` | servr's text sizes for everything in it that uses Elanor's type tokens (12.5 px text, 11.5 px secondary text). A page fills the window, and one with a head card has 12 px between its direct parts. On a phone, buttons, fields and Elanor's `Dropdown` are 44 px high, and fields have 16 px text |
| `data-tenant-page="window"` | the root of a page as high as the window, whose parts scroll by themselves. The page gives the height and the layout itself | all of `data-tenant-page`, and an inset at the edges of the window |
| `data-tenant-parts` | in a page: a block that holds panels beside or below each other, a flex box or a grid | 12 px between the panels. The block loses the padding, the lines and the greatest width that it has with Pi's own colours |
| `data-tenant-head` | a block around the page's `h1` | the head card with the bar at its start, title 20 px. Counts and buttons beside the title go into it too. As an item of a grid it takes the whole width |
| `data-tenant-card` | a panel | white in light mode, the card colour in dark mode, with a line, round corners and an inset of 12 px. Lists of rows in it reach its edges |
| `data-tenant-body` | in a panel: the block with written text, code, a diff or a picture, or one that scrolls. A direct child of the card | it reaches the edges of the panel and touches the strip above it, with no empty ground. Typeface and inset stay those of the page |
| `data-tenant-list` | a list of rows: the `data` of Pi's `RowList`, or a page's own `ul` or `ol` | no bullets, indent or margins of its own. In a card the rows below, up to its edges. In a page or a sheet, also without a card: a boxed field in each `InputRow`, and the room for a state at the end of a row |
| `data-tenant-section` | a section heading (`h2`) | 14 px bold. In a panel it is the strip at the top: make it a direct child of the card |
| `data-tenant-count` | the count in a heading | the pill in the fixed-width typeface |
| `data-tenant-state` | the word for a state | the state pill, by value: `waiting` (yellow: needs the person), `working` (teal), `done` (green: ended or connected), `quiet` (grey: nothing goes on). The word stays: the colour alone tells nothing. A long word wraps in the pill |
| `data-tenant-tools` | a block around a search field and choices | the filter box |
| `data-tenant-tabs` | the block around a group of choices of which one counts | servr's segmented track, with the chosen one filled in the action colour. It takes each `button` and `a` in it. Chosen is the one with `aria-selected="true"` (`role="tab"` in a `role="tablist"`), `aria-pressed="true"` (also Elanor's `SegmentedControl`: put the mark on its `Root`), or `aria-current` with a value other than `false`. Put no other button or link into the block |
| `data-tenant-empty` | the line that says that nothing is there; also Elanor's `EmptyState.Root` | 12 px and muted. Headings and paragraphs in it get the same size, buttons stay buttons |
| `data-tenant-meter` | Elanor's `Meter.Root` | servr's bar: 9 px high, round ends, a track that you can see on a card. The fill keeps the colour of `semantic`. Say the value in a text beside it: the yellow fill of a warning is hard to see on the track in light mode |
| `data-tenant-notice` | a block or line of the page's own. Elanor's `Notice.Root` has this form without the mark | a line in its tone, round corners, 12 px text. The tone is `data-semantic`: `information` (also without a value), `warning` or `negative`. Put Pi's `ErrorLine` into such a block, and draw the block only while there is a text |
| `data-tenant-title` | the title in an `li` of several elements: the direct child of the `li`, or in a block that is one | 14 px bold in the heading colour. The `li` gets the inset and the hover of a row. On a phone a title that is a link or a button is at least 44 px high |

A meter and a notice have their form only inside `data-tenant-page`, so a part that a page shares with a rail keeps its look there. A heading strip with more than the heading in it (a button, a state) is a block with `data-tenant-section`, and its heading gets `data-tenant-title`.

All rules for rows stand below `data-tenant-list`. They reach its direct `li`, the direct children of that `li`, and the few parts that this list names. A list without the mark, a menu and a Markdown list stay as the page draws them. In a card a marked list gives:

- **Rows of Pi** (`ValueRow`, `PickRow`, `InputRow` and the others): line, inset, bold title and hover. In a `<form>` the title has the size of a field name.
- **A `RowNote`**, or another `div` directly in the list: it belongs to the row above it, and has its own space when it comes first.
- **A `RowHeading`** directly before the list: the strip of a group.
- **A page's own row**, an `li` without `data-tenant-title`: its first child is the row, and must be an `a`, a `button` or a `div`. With another element there, for example a `section` or a `span`, the `li` gets only the line. The row gets the look of a row of Pi, the full width, and on a phone at least 44 px of height. A link keeps the underline that the page or the browser gives it. The focus frame of the page or the browser stands inside of the row, because the card cuts off what is outside. All text in it is bold that has no `font` of its own, so give the facts below the title `font: var(--semantic-typography-ui-secondary)`.
- **A page's own row of several elements**, an `li` with `data-tenant-title` in it. The page lays out its elements itself, also a state among them.

Some of this is only a default, and a class of the page wins against it: the bullets, indent and margins above and below of a list, the display, width, height and inset at the sides of a row, and the 44 px of a title. At the start and the end of a card the margin of the list stays that of the card.

Long paths and names wrap in a row, in a note and in a heading. The label of Pi's row stays on one line and ends with dots.

When the last element of a row is a state, or the end of a `ValueRow` that has the state as its value or control, the state takes at most half of the room between the insets and wraps there. The title keeps the rest. This sets the columns of a row that is a grid and has two elements. With an icon in the row, the page sets the columns itself. It does not reach an `li` with `data-tenant-title`.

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

A page's own list: `<ul data-tenant-list="">`, with `<li><a href={path}>{name}</a></li>` for a row of one link.

Know these before you mark a page:

- A rule of the page with one class loses against the marks, but not against the defaults named above. A rule with `:hover` or a media query does too. Take away what fights with a mark only when the page is still right without it.
- A panel that scrolls is a card as a flex column with `min-block-size: 0`, and in it the strip and a `data-tenant-body` with `flex: 1; overflow-y: auto`: see `diff-view.tsx` of `hc-files`.
- A card with a section heading has no `gap`. Put content that needs a gap into one block after the heading.
- Only the direct parts of a page with a head card, and those of a block with `data-tenant-parts`, get the 12 px between them. All other distances stay those of the page. So write no distance for this theme into the page.
- A disabled button keeps Pi's faded look, below 4.5:1: an agreed exception, because WCAG 1.4.3 asks for no contrast on an inactive control.
- A sheet is drawn outside the page, so it needs its own `data-tenant-page`, and each `RowList` in it `data-tenant-list`. The list of choices that a `PickRow` opens on a phone takes no mark and keeps the text sizes of Pi.
- Text in Pi's serif typeface (`--semantic-typography-prose-*`) keeps its size.
- In a layout with two columns, `start-view.module.css` of `hc-start` shows how the head can stand over one column with Pi's own colours, and over both with a mark.

The measures are those of servr's Artifactr. The head card comes from Travelr and the state pill from Commandr, because Artifactr has neither.

## Parts that stay grey

An element with `data-tenant-pi-dark` has Pi's own dark colours while the page is in Torch Dark. `hc-window` marks its left rail (also the drawer on a phone), its line of tabs, its views and the team page. `hc-terminal` marks the page of a terminal. In light mode, and with Dark colours `Pi's own`, the mark does nothing.

- The colours stand once, at the end of `tokens.css`, with the values of `@earendil-works/design-tokens/pi.css`. Only the colours that these parts draw with are there: when Elanor changes one, or when such a part draws with another one, change them there too.
- A marked element without a ground of its own paints `background: var(--tenant-ground, transparent)` and `color: var(--semantic-color-text-primary)`, because behind it is the colour of the page. `--tenant-ground` has a value only in a marked part in Torch Dark.
- The blocks that other plugins draw in the left rail follow it, because they use Elanor's tokens.
- A menu or dialog that opens from such a part is drawn outside of it and has the colours of the page.
- The typeface and the round corners stay those of Torch.

## Preferences (`Light colours`, `Dark colours`)

Two personal preferences are under **Appearance**, beside **Theme**: `tenant.torch-light.light-colours` and `tenant.torch-light.dark-colours`. Each is `Torch` or `Pi's own`, and starts as `Torch`. One does not change the other.

The browser remembers both choices in `localStorage`. The head script reads them before the first paint, together with Pi's Theme and the device's scheme, so a page does not flash in other colours when it loads. An open page follows each change of a choice, of Theme and of the device's scheme.

A terminal reads the page's colours when `data-color-scheme` is written on `<html>`. After each change of its attributes the plugin therefore writes that attribute again with its old value, so that an open terminal takes the colours that count now.

Elements without a stable `data-*` attribute or semantic hook are left to the semantic tokens in `tokens.css`:

- Home's `ValueRow` / provider choice row containers (`rows.rows`, `rows.row`, `rows.mark`) and `AppTile` inner status/title wrappers.
- Home's `Caption` swatches and dotted-underline named buttons.
- Elanor `Popover.Popup` surfaces (which do not carry a fixed `role="menu"` or `role="dialog"`): they inherit `--semantic-color-background-canvas`, `--semantic-color-border-edge`, and `--semantic-shadow-popup` from `tokens.css`.
- Elanor `Card` generic containers without a plugin `data-*` attribute.

## Development

`sh plugins-local/check.sh torch-light <release folder>` checks and tests it in a copy.
