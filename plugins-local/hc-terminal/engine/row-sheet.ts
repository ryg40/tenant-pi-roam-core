// The style rules of what a terminal draws in its shadow root (screen.ts): rows, guesses, cursor and scrollbar. No other
// rule of the page reaches them there; fonts, colours and variables come through by inheritance (terminal.module.css). The
// rules are text here, and not a stylesheet, because the build of a plugin puts each stylesheet into the page.

/** One sheet for all terminals of a page. */
const sheets = new WeakMap<Document, CSSStyleSheet>();

/** The sheet of the rows for the shadow roots of `page`. */
export function rowSheetOf(page: Document): CSSStyleSheet {
	let sheet = sheets.get(page);
	if (sheet === undefined) {
		sheet = new CSSStyleSheet();
		sheet.replaceSync(RULES);
		sheets.set(page, sheet);
	}
	return sheet;
}

const RULES = `
/* What a finger may do is set on the screen (terminal.module.css), and is not inherited by itself. */
* {
	touch-action: inherit;
}

.rows {
	position: relative;
}

/* A terminal larger than the box (another page drives its size) is drawn scaled down to fit it for a person with Use
   (screen.ts); a watcher pans instead. The scale property goes before the cursor's own transform, so its translation is
   scaled too. */
.rows,
.cursor,
.guess {
	scale: var(--term-scale, 1);
	transform-origin: 0 0;
}

/* Selected output: the palette's selection behind it, the text keeping its colours. */
.rows ::selection {
	background: var(--term-selection, var(--semantic-color-background-fill-selected));
}

.row {
	block-size: var(--cell-height);
	overflow: hidden;
	line-height: var(--cell-height);
}

/* Backgrounds fill the whole cell: an inline span's background covers only the font's height, leaving gaps between
   rows of colored lines. */
.row > span {
	display: inline-block;
	block-size: var(--cell-height);
	vertical-align: top;
}

.row .cell {
	overflow: visible;
	text-align: center;
}

/* Block elements are rectangles of the whole cell (row-drawing.ts), not glyphs. */
.row .block {
	block-size: var(--cell-height);
}

.cursor {
	position: absolute;
	inset-block-start: 0;
	inset-inline-start: 0;
	inline-size: var(--cell-width);
	block-size: var(--cell-height);
	background: var(--cursor, var(--term-fg));
	opacity: 0.45;
	pointer-events: none;
}

.cursor[data-style="bar"] {
	inline-size: var(--semantic-dimension-border-width-medium);
	opacity: 1;
}

.cursor[data-style="underline"] {
	inset-block-start: calc(var(--cell-height) - var(--semantic-dimension-border-width-medium));
	block-size: var(--semantic-dimension-border-width-medium);
	opacity: 1;
	/* Scaled from its row's top, not its own: its inset is scaled with the row then. */
	transform-origin: 0 calc(var(--semantic-dimension-border-width-medium) - var(--cell-height));
}

/* The field, which has the focus, is outside (terminal-view.tsx sets data-focus). A variable from there would style every
   row again at each change of the focus. */
.cursor[data-style="hollow"],
:host(:not([data-focus])) .cursor {
	background: none;
	outline: var(--semantic-dimension-border-width-default) solid var(--cursor, var(--term-fg));
	outline-offset: calc(var(--semantic-dimension-border-width-default) * -1);
	opacity: 1;
}

/* Visual-only local prediction overlay above .rows (screen.ts, typed-guess.ts). */
.guess {
	position: absolute;
	inset: 0;
	pointer-events: none;
	-webkit-user-select: none;
	user-select: none;
}

.guessCell {
	position: absolute;
	inset-block-start: 0;
	inset-inline-start: 0;
	inline-size: var(--cell-width);
	block-size: var(--cell-height);
	line-height: var(--cell-height);
	background: var(--term-bg);
	color: var(--term-fg);
	overflow: visible;
	text-align: center;
	box-sizing: border-box;
}

.guessCell[data-underline] {
	border-block-end: var(--semantic-dimension-border-width-default) solid var(--semantic-color-border-primary);
}

.guessCursor {
	position: absolute;
	inset-block-start: 0;
	inset-inline-start: 0;
	inline-size: var(--cell-width);
	block-size: var(--cell-height);
	background: var(--term-fg);
}

/* Where the rows shown are in the scrollback, while scrolled up. */
.scrollbar {
	position: absolute;
	inset-inline-end: 0;
	inline-size: var(--semantic-dimension-border-width-large);
	border-radius: var(--semantic-dimension-radius-full);
	background: var(--semantic-color-border-primary);
	pointer-events: none;
}
`;
