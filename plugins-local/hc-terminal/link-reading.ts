// The text around a cell of the terminal, joined over the ends of rows, with the targets that a program gave to it
// (OSC 8). Read from libghostty-vt when a person points at the cell, never while output is drawn.
// Twin: apps/roam/plugins/terminals/link-reading.ts.

import type { Ghostty, VtTerminal } from "./engine/ghostty.ts";
import { ADDRESS_MAX } from "./link-target.ts";

/** A character of the text: its place there, its cells on the screen (`row`: of the rows shown), and its OSC 8 target. */
export type Spot = {
	readonly start: number;
	readonly row: number;
	readonly column: number;
	readonly width: number;
	readonly uri: string | undefined;
};

/** The joined text, and the character that was pointed at. */
export type Around = { readonly text: string; readonly spots: readonly Spot[]; readonly at: number };

/** The characters of one row, each with its text. */
type Row = { readonly cells: readonly (Omit<Spot, "start"> & { readonly text: string })[]; readonly wraps: boolean };

// GhosttyPointTag, GhosttyCellData, GhosttyCellWide, GhosttyRowData, GhosttyResult
const VIEWPORT = 1;
const SCREEN = 2;
const CELL_WIDE = 3;
const CELL_LINKED = 7;
const WIDE = 1;
const ROW_WRAP = 1;
const SUCCESS = 0;

/** Cells that a program may leave empty at the right edge when it breaks a line itself, as in Herdr. */
const EDGE = 4;

/** The code points of one character that are read, and the bytes of a target. */
const GRAPHEMES = 16;
const URI_BYTES = 8192;

/** The text around the cell at `column` and `row` of the rows shown; `undefined` when no character is there. */
export function textAround(ghostty: Ghostty, vt: VtTerminal, column: number, row: number): Around | undefined {
	const reader = new Reader(ghostty, vt);
	try {
		const hovered = reader.row(row);
		if (hovered === undefined) return undefined;
		const rows = [hovered];
		// The rows of the longest address that opens, above and below.
		const reach = Math.ceil(ADDRESS_MAX / vt.cols);
		const isJoined = (above: number) => {
			const [before, one, next] = [reader.row(above - 1), reader.row(above), reader.row(above + 1)];
			return one !== undefined && next !== undefined && runsOn(before, one, next, vt.cols);
		};
		let first = row;
		while (row - first < reach && isJoined(first - 1)) rows.unshift(reader.row(--first)!);
		let last = row;
		while (last - row < reach && isJoined(last)) rows.push(reader.row(++last)!);
		const around = joined(rows, column, row);
		return around && wholeWords(around, isJoined(first - 1), isJoined(last));
	} finally {
		reader.free();
	}
}

/**
 * Whether the text of `row` goes on in `next`: the terminal wrapped it, both ends have one OSC 8 target, or a program
 * broke a word that is longer than its lines. One full row alone does not tell that: the next word can be another one.
 * So two rows that follow each other, of `before`, `row` and `next`, have to end at the same column.
 */
function runsOn(before: Row | undefined, row: Row, next: Row, cols: number): boolean {
	if (row.wraps) return true;
	const uri = trimmed(row.cells).at(-1)?.uri;
	if (uri !== undefined && uri === trimmed(next.cells)[0]?.uri) return true;
	if (before?.wraps === true || !isBroken(row, next, cols)) return false;
	return (
		endOf(next) === endOf(row) ||
		(before !== undefined && isBroken(before, row, cols) && endOf(before) === endOf(row))
	);
}

/** The start of an address, also behind a bracket or a quote. */
const STARTS = /^[^\p{L}\p{N}]*[a-z][a-z0-9+.-]*:\/\//iu;

/** Whether `row` and `next` can be parts of one word: the first reaches the edge, and no address starts the second. */
function isBroken(row: Row, next: Row, cols: number): boolean {
	const [word, rest] = [wordOf(row), wordOf(next)];
	if (next.wraps || word === undefined || rest === undefined || STARTS.test(rest)) return false;
	return endOf(row) + EDGE >= cols && endOf(next) <= endOf(row);
}

/** The text of a row that is one word; a line of signs is none. */
function wordOf(row: Row): string | undefined {
	const cells = trimmed(row.cells);
	const text = cells.map((cell) => cell.text).join("");
	return cells.some(isBlank) || !/[\p{L}\p{N}]/u.test(text) ? undefined : text;
}

/** The column behind the last character of a row. */
function endOf(row: Row): number {
	const last = trimmed(row.cells).at(-1);
	return last === undefined ? 0 : last.column + last.width;
}

/** `around` without the word at an end where the text runs on unread; `undefined` when the character is in it. */
function wholeWords({ text, spots, at }: Around, cutAbove: boolean, cutBelow: boolean): Around | undefined {
	const from = cutAbove ? spots.findIndex(({ start }) => text[start] === " ") : 0;
	const to = cutBelow ? spots.findLastIndex(({ start }) => text[start] === " ") : spots.length;
	if (from < 0 || at < from || at >= to) return undefined;
	const origin = spots[from]!.start;
	return {
		text: text.slice(origin, spots[to]?.start),
		spots: spots.slice(from, to).map((spot) => ({ ...spot, start: spot.start - origin })),
		at: at - from,
	};
}

/** The rows as one text: where the terminal did not wrap, without the blanks around the break. */
function joined(rows: readonly Row[], column: number, row: number): Around | undefined {
	let text = "";
	const spots: Spot[] = [];
	for (const [index, { cells, wraps }] of rows.entries()) {
		const from = index > 0 && !rows[index - 1]!.wraps ? cells.findIndex((cell) => !isBlank(cell)) : 0;
		const to = index < rows.length - 1 && !wraps ? cells.findLastIndex((cell) => !isBlank(cell)) + 1 : cells.length;
		for (const { text: character, ...cell } of from < 0 ? [] : cells.slice(from, to)) {
			spots.push({ ...cell, start: text.length });
			text += character;
		}
	}
	const at = spots.findIndex((spot) => spot.row === row && spot.column <= column && column < spot.column + spot.width);
	return at < 0 ? undefined : { text, spots, at };
}

type Cell = Row["cells"][number];

function isBlank({ text }: Cell): boolean {
	return text.trim() === "";
}

function trimmed(cells: readonly Cell[]): readonly Cell[] {
	return cells.slice(
		Math.max(
			0,
			cells.findIndex((cell) => !isBlank(cell)),
		),
		cells.findLastIndex((cell) => !isBlank(cell)) + 1,
	);
}

/** Reads rows of the terminal's screen through grid references, in memory of its own until `free`. */
class Reader {
	readonly #ghostty: Ghostty;
	readonly #vt: VtTerminal;
	readonly #memory: number;
	/** Addresses in the memory: a point, a grid reference, a small result, the code points and a target. */
	readonly #ref: number;
	readonly #out: number;
	readonly #graphemes: number;
	readonly #uri: number;
	readonly #size: number;
	/** The first row shown, counted from the start of the history. */
	readonly #top: number | undefined;
	/** The rows that were read. */
	readonly #rows = new Map<number, Row | undefined>();

	constructor(ghostty: Ghostty, vt: VtTerminal) {
		this.#ghostty = ghostty;
		this.#vt = vt;
		const point = ghostty.size("GhosttyPoint");
		this.#size = point + 32 + GRAPHEMES * 4 + URI_BYTES;
		this.#memory = ghostty.alloc(this.#size);
		// The point is the largest of the aligned parts and has a whole number of 8 bytes.
		this.#ref = this.#memory + point;
		this.#out = this.#ref + 16;
		this.#graphemes = this.#ref + 32;
		this.#uri = this.#graphemes + GRAPHEMES * 4;
		if (!this.#refer(VIEWPORT, 0)) return;
		if (ghostty.call("ghostty_terminal_point_from_grid_ref", vt.handle, this.#ref, SCREEN, this.#out) !== SUCCESS)
			return;
		this.#top = ghostty.view().getUint32(this.#out + ghostty.field("GhosttyPointCoordinate", "y"), true);
	}

	free(): void {
		this.#ghostty.free(this.#memory, this.#size);
	}

	/** The row `row` of the rows shown, also one above or below them; `undefined` when there is none. */
	row(row: number): Row | undefined {
		if (!this.#rows.has(row)) this.#rows.set(row, this.#read(row));
		return this.#rows.get(row);
	}

	#read(row: number): Row | undefined {
		if (this.#top === undefined || this.#top + row < 0 || !this.#refer(SCREEN, this.#top + row)) return undefined;
		const ghostty = this.#ghostty;
		ghostty.call("ghostty_grid_ref_row", this.#ref, this.#out);
		ghostty.call("ghostty_row_get", ghostty.view().getBigUint64(this.#out, true), ROW_WRAP, this.#out);
		const wraps = ghostty.view().getUint8(this.#out) !== 0;
		const cells: Cell[] = [];
		for (let column = 0; column < this.#vt.cols; column++) {
			ghostty.view().setUint16(this.#ref + ghostty.field("GhosttyGridRef", "x"), column, true);
			ghostty.call("ghostty_grid_ref_cell", this.#ref, this.#out);
			const cell = ghostty.view().getBigUint64(this.#out, true);
			ghostty.call("ghostty_cell_get", cell, CELL_WIDE, this.#out);
			const wide = ghostty.view().getUint32(this.#out, true);
			// The rest of a wide character, or the cell that one left empty at the end of a row.
			if (wide > WIDE) continue;
			ghostty.call("ghostty_cell_get", cell, CELL_LINKED, this.#out);
			const uri = ghostty.view().getUint8(this.#out) === 0 ? undefined : this.#target();
			cells.push({ text: this.#character(), row, column, width: wide === WIDE ? 2 : 1, uri });
		}
		return { cells, wraps };
	}

	/** Points the grid reference at the first cell of the row `y`, counted as `tag` says. */
	#refer(tag: number, y: number): boolean {
		const ghostty = this.#ghostty;
		const view = ghostty.view();
		const place = this.#memory + ghostty.field("GhosttyPoint", "value");
		view.setUint32(this.#memory + ghostty.field("GhosttyPoint", "tag"), tag, true);
		view.setUint16(place + ghostty.field("GhosttyPointCoordinate", "x"), 0, true);
		view.setUint32(place + ghostty.field("GhosttyPointCoordinate", "y"), y, true);
		return ghostty.call("ghostty_terminal_grid_ref", this.#vt.handle, this.#memory, this.#ref) === SUCCESS;
	}

	#character(): string {
		const ghostty = this.#ghostty;
		ghostty.view().setUint32(this.#out, 0, true);
		ghostty.call("ghostty_grid_ref_graphemes", this.#ref, this.#graphemes, GRAPHEMES, this.#out);
		const view = ghostty.view();
		const count = Math.min(view.getUint32(this.#out, true), GRAPHEMES);
		const points = Array.from({ length: count }, (_, index) => view.getUint32(this.#graphemes + index * 4, true));
		return String.fromCodePoint(...points.filter((point) => point !== 0)) || " ";
	}

	/** The OSC 8 target of the cell. One that is too long is `""`, which opens nothing. */
	#target(): string {
		const ghostty = this.#ghostty;
		ghostty.view().setUint32(this.#out, 0, true);
		const result = ghostty.call("ghostty_grid_ref_hyperlink_uri", this.#ref, this.#uri, URI_BYTES, this.#out);
		if (result !== SUCCESS) return "";
		return new TextDecoder().decode(ghostty.bytes(this.#uri, ghostty.view().getUint32(this.#out, true)));
	}
}
