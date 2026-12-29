// What a finger selects: a long press on output is the browser's, with its handles and its Copy menu. The terminal takes
// the same cells as its own selection, so the text is copied by one rule and goes on with its output. A row that is
// drawn anew ends the browser's selection; from then on the terminal shows its own.

import type { Screen } from "./screen.ts";
import type { ViewCell } from "./vt-selection.ts";

/** The browser's selection over the rows of one `screen`. */
export class BrowserSelection {
	readonly #screen: Screen;
	/** The ends of the browser's selection as it was taken. */
	#taken: StaticRange | undefined;

	constructor(screen: Screen) {
		this.#screen = screen;
	}

	/** Whether the browser shows what is selected. */
	get isTaken(): boolean {
		return this.#taken !== undefined;
	}

	/** Whether the browser has a selection that began in the rows. */
	get exists(): boolean {
		return this.#range() !== undefined;
	}

	/** Takes the browser's selection: its first and its last cell. */
	take(): { readonly start: ViewCell; readonly end: ViewCell } | undefined {
		const range = this.#range();
		const cells = range === undefined ? undefined : cellsOf(range, this.#screen);
		this.#taken = range === undefined || cells === undefined ? undefined : new StaticRange(range);
		return cells;
	}

	/** Whether the rows were drawn without ending the selection that was taken. */
	get stands(): boolean {
		const [now, taken] = [this.#range(), this.#taken];
		return (
			now !== undefined &&
			taken !== undefined &&
			now.startContainer === taken.startContainer &&
			now.startOffset === taken.startOffset &&
			now.endContainer === taken.endContainer &&
			now.endOffset === taken.endOffset
		);
	}

	/** Lets go of the browser's selection, and ends it. */
	drop(): void {
		if (this.#taken === undefined) return;
		this.#taken = undefined;
		if (this.exists) window.getSelection()?.removeAllRanges();
	}

	#range(): Range | undefined {
		const selection = window.getSelection();
		if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return undefined;
		return this.#screen.rows.contains(selection.anchorNode) ? selection.getRangeAt(0) : undefined;
	}
}

/** The first and the last cell of `range` in the rows of `screen`; `undefined` when it has none. */
function cellsOf(range: Range, screen: Screen): { readonly start: ViewCell; readonly end: ViewCell } | undefined {
	const start = edgeOf(range.startContainer, range.startOffset, screen) ?? { column: 0, row: 0 };
	// Behind the last character, so its cell is the one before.
	const edge = edgeOf(range.endContainer, range.endOffset, screen) ?? { column: 0, row: screen.rows.children.length };
	const end = edge.column > 0 ? edge : { column: Number.POSITIVE_INFINITY, row: edge.row - 1 };
	if (end.row < start.row || (end.row === start.row && end.column <= start.column)) return undefined;
	return { start, end: { column: end.column - 1, row: end.row } };
}

/** The cell in front of which a place of the document is; `undefined` outside of the rows. */
function edgeOf(node: Node, offset: number, { rows, cell }: Screen): ViewCell | undefined {
	if (node === rows) return { column: 0, row: offset };
	const row = [...rows.children].findIndex((each) => each.contains(node));
	if (row < 0) return undefined;
	const line = rows.children[row]!;
	let column = 0;
	for (const [index, box] of [...line.children].entries()) {
		// A row's children are only ever the boxes of `row-drawing.ts`: one of cells has its width set, a run of characters
		// with a cell each has none.
		const pixels = (box as HTMLElement).style.width;
		if (node === line ? index === offset : box.contains(node)) {
			if (node === line || offset === 0) return { column, row };
			if (pixels === "" && node !== box) return { column: column + offset, row };
			return { column: column + widthOf(box, pixels, cell.width), row };
		}
		column += widthOf(box, pixels, cell.width);
	}
	return { column: node === line ? column : 0, row };
}

/** How many cells `box`, `pixels` wide, covers. */
function widthOf(box: Element, pixels: string, cellWidth: number): number {
	return pixels === "" ? (box.textContent ?? "").length : Math.round(Number.parseFloat(pixels) / cellWidth);
}
