// A terminal's screen in the DOM: its rows, the cursor, and a scrollbar while the rows shown are up in the scrollback.
// It knows which cells hold text: a long press there is the browser's selection, elsewhere the field's Paste menu. A
// terminal larger than the box (another page drives its size) is drawn scaled down to fit it, never up, for a person
// with Use (a watcher's pans instead, `terminal-session.ts`): the rows and the cursor at `--term-scale`, so a shown
// cell is the measured one times the scale.
// A row libghostty reports changed is drawn again only when its cells differ from what it shows: programs that repaint
// their whole screen at each key (or scroll it by a line) rewrite rows with what they held, and rebuilding a row's
// boxes, then laying them out and painting them, is most of a frame's cost.
// All of it is in a shadow root: the browser would match each new box against the thousands of rules of the page.

import { BOLD, type Cell, type Frame, INVERSE, INVISIBLE, ITALIC, type VtTerminal } from "./ghostty.ts";
import { knownCell } from "./page-look.ts";
import { drawRow } from "./row-drawing.ts";
import { rowSheetOf } from "./row-sheet.ts";
import type { GuessOverlay } from "./typed-guess.ts";
import type { SelectedCells, ShownSelection, ViewCell } from "./vt-selection.ts";

/** A cell's size in pixels. */
export type CellSize = { readonly width: number; readonly height: number };

/** The fewest columns and rows a terminal is sized to, and the most (the contract's `TerminalSize`). */
const MIN_COLS = 10;
const MIN_ROWS = 3;
const MAX_CELLS = 1000;

/** A terminal's rows, cursor and scrollbar inside `content`, the element in the terminal's font. */
export class Screen {
	readonly #content: HTMLElement;
	/** Where the rows, the guesses, the cursor and the scrollbar are, out of reach of the page's style rules. */
	readonly root: ShadowRoot;
	readonly #rows: HTMLElement;
	readonly #cursor: HTMLElement;
	readonly #scrollbar: HTMLElement;
	#guess: HTMLElement | undefined;
	#cell: CellSize = { width: 8, height: 16 };
	/** How much the rows are scaled down to fit the box (1: not at all). */
	#scale = 1;
	/** The cells each row shows, by row, at `#drawnWidth` pixels a cell (boxes beyond ASCII take that width). */
	#drawn: (readonly Cell[])[] = [];
	#drawnWidth = 0;
	/** The selected cells as drawn. */
	#selected: ShownSelection | undefined;
	/** Real hardware cursor from the latest `draw`, restored when a prediction overlay clears. */
	#realCursor: Frame["cursor"];
	#guessVisible = false;
	/** The cell an agent draws as its cursor, while the cursor of a guess stands in its place: drawn as a plain one. */
	#replacedCursor: ViewCell | undefined;

	constructor(content: HTMLElement) {
		this.#content = content;
		this.#rows = document.createElement("div");
		this.#rows.className = "rows";
		this.#cursor = document.createElement("div");
		this.#cursor.className = "cursor";
		this.#cursor.hidden = true;
		this.#scrollbar = document.createElement("div");
		this.#scrollbar.className = "scrollbar";
		this.#scrollbar.hidden = true;
		this.root = content.attachShadow({ mode: "open" });
		this.root.adoptedStyleSheets = [rowSheetOf(content.ownerDocument)];
		// Hardware cursor paints after any guess layer so Enter-clear cells never cover it. The slot shows what the page
		// itself puts over the rows (the lines under a link).
		this.root.append(this.#rows, this.#cursor, this.#scrollbar, document.createElement("slot"));
		this.#styleCell();
	}

	/** Creates or removes the visual-only prediction layer so turning local echo off leaves no guess DOM active. */
	setGuessEnabled(enabled: boolean): void {
		if (enabled) {
			if (this.#guess !== undefined) return;
			const layer = document.createElement("div");
			layer.className = "guess";
			layer.hidden = true;
			layer.setAttribute("aria-hidden", "true");
			layer.setAttribute("data-hc-guess-layer", "");
			this.#rows.after(layer);
			this.#guess = layer;
			return;
		}
		if (this.#guess === undefined) return;
		this.#guessVisible = false;
		this.#guess.replaceChildren();
		this.#guess.hidden = true;
		this.#guess.remove();
		this.#guess = undefined;
	}

	/** The rows' element. */
	get rows(): HTMLElement {
		return this.#rows;
	}

	/** How many rows are drawn. */
	get shownRows(): number {
		return this.#rows.children.length;
	}

	/** The cell's size, as last measured. */
	get cell(): CellSize {
		return this.#cell;
	}

	/** A cell as drawn now: the measured one, scaled (see the file's head). */
	get shownCell(): CellSize {
		return { width: this.#cell.width * this.#scale, height: this.#cell.height * this.#scale };
	}

	/** Takes the cell of the screen's font, measured once for the page's look (`page-look.ts`). */
	measure(): void {
		const cell = knownCell(this.#content, () => cellOf(this.#content, this.root));
		// The same one: nothing to write, so the next reading needs no new layout.
		if (cell.width === this.#cell.width && cell.height === this.#cell.height) return;
		this.#cell = cell;
		this.#styleCell();
	}

	#styleCell(): void {
		this.#content.style.setProperty("--cell-width", `${this.#cell.width}px`);
		this.#content.style.setProperty("--cell-height", `${this.#cell.height}px`);
	}

	/** How many columns and rows fit the screen, unscaled. */
	size(): { readonly cols: number; readonly rows: number } {
		return cellsIn(this.#content, this.#cell);
	}

	/**
	 * Scales the rows down so a terminal of `cols` by `rows` fits the box, or not at all where it fits; whether the
	 * scale changed.
	 */
	scaleTo(cols: number, rows: number): boolean {
		const { width, height } = innerOf(this.#content);
		const scale = Math.min(1, width / (cols * this.#cell.width), height / (rows * this.#cell.height));
		// Scaled, the rows keep the terminal's whole width: each row clips at its box before it is scaled.
		this.#rows.style.inlineSize = scale === 1 ? "" : `${cols * this.#cell.width}px`;
		if (scale === this.#scale) return false;
		this.#scale = scale;
		if (scale === 1) this.#content.style.removeProperty("--term-scale");
		else this.#content.style.setProperty("--term-scale", String(scale));
		return true;
	}

	/** Draws `frame` of `vt` with its `selected` cells; the cursor's place is handed to `onCursor` (the field follows it). */
	draw(
		frame: Frame,
		vt: VtTerminal,
		selected: ShownSelection | undefined,
		onCursor: (left: number, top: number) => void,
	): void {
		const rows = this.#rows;
		while (rows.children.length < frame.rows) {
			const row = document.createElement("div");
			row.className = "row";
			rows.append(row);
		}
		while (rows.children.length > frame.rows) rows.lastElementChild?.remove();
		this.#drawn.length = Math.min(this.#drawn.length, frame.rows);
		if (this.#drawnWidth !== this.#cell.width) {
			this.#drawn = [];
			this.#drawnWidth = this.#cell.width;
		}
		const before = this.#selected;
		this.#selected = selected;
		for (const { y, cells } of frame.changed) {
			const shown = this.#drawn[y];
			if (shown !== undefined && sameCells(shown, cells) && sameColumns(before?.get(y), selected?.get(y))) continue;
			this.#drawn[y] = cells;
			this.#drawRow(y);
		}
		if (before !== undefined || selected !== undefined)
			this.#drawSelected(before, new Set(frame.changed.map(({ y }) => y)));
		this.#realCursor = frame.cursor;
		this.#applyCursor(frame.cursor, onCursor);
		this.#drawScrollbar(vt);
	}

	/** Draws the `selected` cells alone: the rest of the rows is as it was. */
	drawSelection(selected: ShownSelection | undefined): void {
		const before = this.#selected;
		this.#selected = selected;
		this.#drawSelected(before);
	}

	/** Draws the rows whose selected cells are others than `before`, but not those `done`. */
	#drawSelected(before: ShownSelection | undefined, done?: ReadonlySet<number>): void {
		const now = this.#selected;
		for (let y = 0; y < this.#drawn.length; y++) {
			if (done?.has(y) !== true && !sameColumns(before?.get(y), now?.get(y))) this.#drawRow(y);
		}
	}

	#drawRow(y: number): void {
		// Rows are only ever this screen's divs (`draw`).
		const row = this.#rows.children[y] as HTMLElement | undefined;
		let cells = this.#drawn[y];
		if (row === undefined || cells === undefined) return;
		const replaced = this.#replacedCursor;
		if (replaced?.row === y)
			cells = cells.map((cell, x) => (x === replaced.column ? { ...cell, flags: cell.flags & ~INVERSE } : cell));
		drawRow(row, cells, this.#cell.width, { cell: "cell", block: "cell block" }, this.#selected?.get(y));
	}

	/**
	 * Takes the agent's own cursor out of its row, or gives it back. A guessed cell over it is not enough: at a fraction of
	 * a pixel its edge shows through, as a second cursor behind the letters.
	 */
	#replaceCursor(cell: ViewCell | undefined): void {
		const before = this.#replacedCursor;
		if (before?.row === cell?.row && before?.column === cell?.column) return;
		this.#replacedCursor = cell;
		if (before !== undefined) this.#drawRow(before.row);
		if (cell !== undefined && cell.row !== before?.row) this.#drawRow(cell.row);
	}

	/** Draws the visual-only prediction overlay, or clears it and restores the program's real cursor when undefined. */
	drawGuess(overlay: GuessOverlay | undefined, onCursor: (left: number, top: number) => void): void {
		if (overlay === undefined) {
			if (!this.#guessVisible) return;
			this.#guessVisible = false;
			if (this.#guess !== undefined) {
				this.#guess.replaceChildren();
				this.#guess.hidden = true;
			}
			this.#replaceCursor(undefined);
			this.#applyCursor(this.#realCursor, onCursor);
			return;
		}
		if (this.#guess === undefined) this.setGuessEnabled(true);
		const guess = this.#guess!;
		this.#guessVisible = true;
		const fragment = document.createDocumentFragment();
		const { width: cellW, height: cellH } = this.#cell;
		for (const cell of overlay.cells) {
			if (!cell.clear && (cell.flags & INVISIBLE) !== 0) continue;
			const span = document.createElement("span");
			span.className = "guessCell";
			span.dataset.row = String(cell.y);
			span.dataset.col = String(cell.x);
			if (cell.clear) span.setAttribute("data-clear", "");
			if (cell.underline) span.setAttribute("data-underline", "");
			span.style.transform = `translate(${cell.x * cellW}px, ${cell.y * cellH}px)`;
			span.textContent = cell.clear ? " " : cell.text;
			if (cell.fg !== -1) span.style.color = colorHex(cell.fg);
			if (cell.bg !== -1) span.style.background = colorHex(cell.bg);
			if (cell.flags & BOLD) span.style.fontWeight = "bold";
			if (cell.flags & ITALIC) span.style.fontStyle = "italic";
			fragment.append(span);
		}
		const { x, y, drawnAt } = overlay.cursor;
		const left = x * cellW;
		const top = y * cellH;
		this.#replaceCursor(drawnAt === undefined ? undefined : { column: drawnAt, row: y });
		if (drawnAt !== undefined) {
			const cursor = document.createElement("span");
			cursor.className = "guessCursor";
			cursor.style.transform = `translate(${left}px, ${top}px)`;
			fragment.append(cursor);
			this.#cursor.hidden = true;
		} else {
			this.#applyCursor(
				{
					x,
					y,
					style: this.#realCursor?.style ?? "block",
					blinking: this.#realCursor?.blinking ?? false,
					...(this.#realCursor?.color === undefined ? {} : { color: this.#realCursor.color }),
				},
				onCursor,
			);
		}
		guess.replaceChildren(fragment);
		guess.hidden = false;
		if (drawnAt !== undefined) onCursor(left * this.#scale, top * this.#scale);
	}

	/** Empties the screen (no terminal shown). */
	clear(): void {
		this.#rows.replaceChildren();
		this.#drawn = [];
		this.#selected = undefined;
		this.#cursor.hidden = true;
		this.#scrollbar.hidden = true;
		this.#guessVisible = false;
		this.#replacedCursor = undefined;
		if (this.#guess !== undefined) {
			this.#guess.replaceChildren();
			this.#guess.hidden = true;
		}
		this.#realCursor = undefined;
	}

	/**
	 * Whether a character of the output is under the point `x`, `y` (in the window). Columns come from the row's boxes:
	 * an ASCII run has a character per column, any other box covers its cells (`row-drawing.ts`).
	 */
	textAt(x: number, y: number): boolean {
		const box = this.#rows.getBoundingClientRect();
		const shown = this.shownCell;
		const row = this.#rows.children[Math.floor((y - box.top) / shown.height)];
		const column = Math.floor((x - box.left) / shown.width);
		for (const { span, start, width, isRun } of this.#boxesOf(row)) {
			const text = span.textContent ?? "";
			if (column < start + width) return /\S/.test(isRun ? (text[column - start] ?? "") : text);
		}
		return false;
	}

	/** The first and the last cell of `range`, which the browser selected in the rows; `undefined` when it has none. */
	cellsOf(range: StaticRange): { readonly start: ViewCell; readonly end: ViewCell } | undefined {
		const start = this.#edgeOf(range.startContainer, range.startOffset) ?? { column: 0, row: 0 };
		// Behind the last character, so its cell is the one before.
		const edge = this.#edgeOf(range.endContainer, range.endOffset) ?? { column: 0, row: this.shownRows };
		const end = edge.column > 0 ? edge : { column: Number.POSITIVE_INFINITY, row: edge.row - 1 };
		if (end.row < start.row || (end.row === start.row && end.column <= start.column)) return undefined;
		return { start, end: { column: end.column - 1, row: end.row } };
	}

	/** The cell in front of which a place of the document is; `undefined` outside of the rows. */
	#edgeOf(node: Node, offset: number): ViewCell | undefined {
		if (node === this.#rows) return { column: 0, row: offset };
		const row = [...this.#rows.children].findIndex((each) => each.contains(node));
		if (row < 0) return undefined;
		const boxes = [...this.#boxesOf(this.#rows.children[row])];
		if (node === this.#rows.children[row]) {
			const last = boxes.at(-1);
			return { column: boxes[offset]?.start ?? (last === undefined ? 0 : last.start + last.width), row };
		}
		const box = boxes.find(({ span }) => span.contains(node));
		if (box === undefined) return { column: 0, row };
		// In the text of a run each character is a cell; any other box is one character.
		const inside = box.isRun && node !== box.span ? offset : offset === 0 ? 0 : box.width;
		return { column: box.start + inside, row };
	}

	/** The boxes of a drawn row with their first column and how many they cover (`row-drawing.ts`). */
	*#boxesOf(
		row: Element | undefined,
	): Iterable<{ readonly span: Element; readonly start: number; readonly width: number; readonly isRun: boolean }> {
		let start = 0;
		for (const span of row?.children ?? []) {
			// A box of cells has its width set; a run has none.
			const pixels = (span as HTMLElement).style.width;
			const isRun = pixels === "";
			const width = isRun
				? (span.textContent ?? "").length
				: Math.round(Number.parseFloat(pixels) / this.#cell.width);
			yield { span, start, width, isRun };
			start += width;
		}
	}

	#applyCursor(cursor: Frame["cursor"], onCursor: (left: number, top: number) => void): void {
		this.#cursor.hidden = cursor === undefined;
		if (cursor === undefined) return;
		const left = cursor.x * this.#cell.width;
		const top = cursor.y * this.#cell.height;
		// The cursor's translation is scaled with it (`--term-scale`); the field follows where it is drawn.
		this.#cursor.style.transform = `translate(${left}px, ${top}px)`;
		this.#cursor.dataset.style = cursor.style;
		if (cursor.color === undefined) this.#cursor.style.removeProperty("--cursor");
		else this.#cursor.style.setProperty("--cursor", colorHex(cursor.color));
		onCursor(left * this.#scale, top * this.#scale);
	}

	#drawScrollbar(vt: VtTerminal): void {
		const { total, offset, length } = vt.scrollbar();
		const back = length > 0 && offset + length < total;
		this.#scrollbar.hidden = !back;
		if (!back) return;
		// Along the rows as drawn: scaled down, they don't reach the box's foot.
		const shown = vt.rows * this.shownCell.height;
		this.#scrollbar.style.top = `${(offset / total) * shown}px`;
		this.#scrollbar.style.height = `${Math.max(length / total, 0.04) * shown}px`;
	}
}

/** `color` (0xRRGGBB) as CSS hex. */
function colorHex(color: number): string {
	return `#${color.toString(16).padStart(6, "0")}`;
}

/** Whether two rows have the same cells selected. */
function sameColumns(a: SelectedCells | undefined, b: SelectedCells | undefined): boolean {
	return a?.from === b?.from && a?.to === b?.to;
}

/** Whether two rows of cells draw alike. */
function sameCells(a: readonly Cell[], b: readonly Cell[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const x = a[i]!;
		const y = b[i]!;
		if (x.text !== y.text || x.width !== y.width || x.fg !== y.fg || x.bg !== y.bg || x.flags !== y.flags)
			return false;
	}
	return true;
}

/** The cell's size in `element`'s font, measured in its shadow `root`: a run of 100 characters' width, the line's height. */
function cellOf(element: HTMLElement, root: ShadowRoot): CellSize {
	const probe = document.createElement("span");
	probe.textContent = "W".repeat(100);
	probe.style.visibility = "hidden";
	probe.style.position = "absolute";
	root.append(probe);
	const box = probe.getBoundingClientRect();
	probe.remove();
	const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
	return { width: box.width / 100 || 8, height: Number.isFinite(lineHeight) ? lineHeight : box.height || 16 };
}

/** `element`'s content box in pixels: its client box less its padding. */
function innerOf(element: HTMLElement): { readonly width: number; readonly height: number } {
	const style = getComputedStyle(element);
	return {
		width: element.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight),
		height: element.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom),
	};
}

/** How many cells of `cell` fit `element`'s content box, within a terminal's bounds. */
function cellsIn(element: HTMLElement, cell: CellSize): { readonly cols: number; readonly rows: number } {
	const { width, height } = innerOf(element);
	return {
		cols: Math.max(MIN_COLS, Math.min(MAX_CELLS, Math.floor(width / cell.width))),
		rows: Math.max(MIN_ROWS, Math.min(MAX_CELLS, Math.floor(height / cell.height))),
	};
}
