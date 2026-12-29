// The selection of one terminal, held by libghostty-vt: it follows its text while output goes on, over the whole
// history, and Ghostty's own gesture makes a drag, a word and a line of it. Nothing here is drawn: `shown` says which
// cells of the rows on the screen are selected.

import type { Ghostty, VtTerminal } from "./ghostty.ts";

/** A cell of the rows shown. */
export type ViewCell = { readonly column: number; readonly row: number };

/** The mouse over the grid of the rows shown, in pixels from its corner, and that grid's cell. */
export type GridPoint = {
	readonly x: number;
	readonly y: number;
	readonly cellWidth: number;
	readonly cellHeight: number;
};

/** The selected columns of one row, from `from` up to `to`. */
export type SelectedCells = { readonly from: number; readonly to: number };

/** The selected cells of the rows shown, by row; a row without any has none. */
export type ShownSelection = ReadonlyMap<number, SelectedCells>;

const SUCCESS = 0;
// GhosttyTerminalOption, GhosttyTerminalData
const OPT_SELECTION = 22;
const DATA_SELECTION = 31;
// GhosttyPointTag
const VIEWPORT = 1;
const SCREEN = 2;
// GhosttySelectionGestureEventType
const PRESS = 0;
const RELEASE = 1;
const DRAG = 2;
// GhosttySelectionGestureEventOption
const EVENT_REF = 1;
const EVENT_POSITION = 2;
const EVENT_REPEAT_DISTANCE = 3;
const EVENT_TIME = 4;
const EVENT_REPEAT_INTERVAL = 5;
const EVENT_GEOMETRY = 9;

/** The gesture takes the cell in whole units, so positions go in at this many units a pixel (as in Herdr). */
const SUBPIXEL = 64;

/** Presses at most this long (ms) and this far (pixels) apart are a double or a triple click. */
export const REPEAT_MS = 500;
export const REPEAT_PIXELS = 4;

/** Bytes for the results and arguments of one call, and the selection and the point that stay beside them. */
const SCRATCH = 64;
const MEMORY = SCRATCH + 64;

/** The selection of `vt`. Free it before the terminal. */
export class VtSelection {
	readonly #ghostty: Ghostty;
	readonly #vt: VtTerminal;
	readonly #memory: number;
	/** Where a GhosttySelection is read to and written from. */
	readonly #selection: number;
	readonly #end: number;
	/** The gesture and its events, made at the first press. */
	#gesture: { readonly handle: number; readonly events: readonly number[] } | undefined;

	constructor(ghostty: Ghostty, vt: VtTerminal) {
		this.#ghostty = ghostty;
		this.#vt = vt;
		this.#memory = ghostty.alloc(MEMORY);
		this.#selection = this.#memory + SCRATCH;
		this.#end = this.#selection + ghostty.field("GhosttySelection", "end");
	}

	/** Whether anything is selected. */
	get exists(): boolean {
		return this.#ghostty.call("ghostty_terminal_get", this.#vt.handle, DATA_SELECTION, this.#selection) === SUCCESS;
	}

	/** The mouse went down at `time` (ms): ends the old selection; a second and a third press select a word and a line. */
	press(at: GridPoint, time: number): void {
		const ghostty = this.#ghostty;
		const event = this.#aim(PRESS, at);
		const set = (option: number) => ghostty.call("ghostty_selection_gesture_event_set", event, option, this.#memory);
		ghostty.view().setBigUint64(this.#memory, BigInt(Math.round(time * 1e6)), true);
		set(EVENT_TIME);
		ghostty.view().setBigUint64(this.#memory, BigInt(REPEAT_MS * 1e6), true);
		set(EVENT_REPEAT_INTERVAL);
		ghostty.view().setFloat64(this.#memory, REPEAT_PIXELS * SUBPIXEL, true);
		set(EVENT_REPEAT_DISTANCE);
		if (!this.#apply(event)) this.clear();
	}

	/** The mouse moved with its button down. */
	drag(at: GridPoint): void {
		const ghostty = this.#ghostty;
		const event = this.#aim(DRAG, at);
		const type = "GhosttySelectionGestureGeometry";
		const set = (name: string, value: number) =>
			ghostty.view().setUint32(this.#memory + ghostty.field(type, name), Math.round(value), true);
		set("columns", this.#vt.cols);
		set("cell_width", at.cellWidth * SUBPIXEL);
		set("padding_left", 0);
		set("screen_height", at.cellHeight * this.#vt.rows * SUBPIXEL);
		ghostty.call("ghostty_selection_gesture_event_set", event, EVENT_GEOMETRY, this.#memory);
		this.#apply(event);
	}

	/** The button came up. */
	release(at: GridPoint): void {
		this.#apply(this.#aim(RELEASE, at));
	}

	/** Moves the end of the selection to `cell` and keeps its start. */
	extend(cell: ViewCell): void {
		// This press is none of the gesture, so a press after it is no second one.
		if (this.#gesture !== undefined)
			this.#ghostty.call("ghostty_selection_gesture_reset", this.#gesture.handle, this.#vt.handle);
		if (this.exists && this.#refer(cell, this.#end)) this.#install();
	}

	/** Selects from `start` to `end`, both with their cells. */
	select(start: ViewCell, end: ViewCell): void {
		this.#ghostty.bytes(this.#selection, this.#ghostty.size("GhosttySelection")).fill(0);
		if (this.#refer(start, this.#selection) && this.#refer(end, this.#end)) this.#install();
	}

	/** Selects the screen and its whole history; a full-screen program has only its screen. */
	selectAll(): void {
		if (this.#ghostty.call("ghostty_terminal_select_all", this.#vt.handle, this.#selection) === SUCCESS)
			this.#install();
		else this.clear();
	}

	/** Selects nothing. */
	clear(): void {
		this.#ghostty.call("ghostty_terminal_set", this.#vt.handle, OPT_SELECTION, 0);
	}

	/**
	 * The selected text as the program wrote it: soft-wrapped rows joined, trailing blanks cut, a wide character one
	 * time; "" when nothing is selected.
	 */
	text(): string {
		return this.exists ? this.#vt.text(this.#selection) : "";
	}

	/** The selected cells of the rows shown; `undefined` when nothing is selected. */
	shown(): ShownSelection | undefined {
		if (!this.exists) return undefined;
		let start = this.#placeOf(this.#selection);
		let end = this.#placeOf(this.#end);
		if (start === undefined || end === undefined) return undefined;
		if (start.row > end.row || (start.row === end.row && start.column > end.column)) [start, end] = [end, start];
		const { offset } = this.#vt.scrollbar();
		const shown = new Map<number, SelectedCells>();
		const last = Math.min(end.row, offset + this.#vt.rows - 1);
		for (let row = Math.max(start.row, offset); row <= last; row++) {
			shown.set(row - offset, {
				from: row === start.row ? start.column : 0,
				to: row === end.row ? end.column + 1 : this.#vt.cols,
			});
		}
		return shown;
	}

	free(): void {
		const ghostty = this.#ghostty;
		if (this.#gesture !== undefined) {
			for (const event of this.#gesture.events) ghostty.call("ghostty_selection_gesture_event_free", event);
			ghostty.call("ghostty_selection_gesture_free", this.#gesture.handle, this.#vt.handle);
		}
		ghostty.free(this.#memory, MEMORY);
	}

	/** The gesture's event of `type`, over the cell and at the position of `at`. */
	#aim(type: number, at: GridPoint): number {
		const ghostty = this.#ghostty;
		this.#gesture ??= {
			handle: ghostty.create("ghostty_selection_gesture_new"),
			events: [PRESS, RELEASE, DRAG].map((each) => ghostty.create("ghostty_selection_gesture_event_new", each)),
		};
		const event = this.#gesture.events[type]!;
		this.#refer(cellAt(at), this.#memory);
		ghostty.call("ghostty_selection_gesture_event_set", event, EVENT_REF, this.#memory);
		if (type === RELEASE) return event;
		const view = ghostty.view();
		view.setFloat64(this.#memory + ghostty.field("GhosttySurfacePosition", "x"), at.x * SUBPIXEL, true);
		view.setFloat64(this.#memory + ghostty.field("GhosttySurfacePosition", "y"), at.y * SUBPIXEL, true);
		ghostty.call("ghostty_selection_gesture_event_set", event, EVENT_POSITION, this.#memory);
		return event;
	}

	/** Hands `event` to the gesture and takes what it selects; whether it selects anything. */
	#apply(event: number): boolean {
		const { handle } = this.#gesture!;
		const result = this.#ghostty.call(
			"ghostty_selection_gesture_event",
			handle,
			this.#vt.handle,
			event,
			this.#selection,
		);
		if (result !== SUCCESS) return false;
		this.#install();
		return true;
	}

	/** Makes what is in `#selection` the terminal's selection, which then follows its text. */
	#install(): void {
		this.#ghostty.call("ghostty_terminal_set", this.#vt.handle, OPT_SELECTION, this.#selection);
	}

	/** Writes a reference to `cell`, moved into the rows shown, to `out`. */
	#refer(cell: ViewCell, out: number): boolean {
		const ghostty = this.#ghostty;
		const point = this.#memory + 16;
		const at = point + ghostty.field("GhosttyPoint", "value");
		const view = ghostty.view();
		view.setUint32(point + ghostty.field("GhosttyPoint", "tag"), VIEWPORT, true);
		view.setUint16(
			at + ghostty.field("GhosttyPointCoordinate", "x"),
			Math.max(0, Math.min(this.#vt.cols - 1, cell.column)),
			true,
		);
		view.setUint32(
			at + ghostty.field("GhosttyPointCoordinate", "y"),
			Math.max(0, Math.min(this.#vt.rows - 1, cell.row)),
			true,
		);
		return ghostty.call("ghostty_terminal_grid_ref", this.#vt.handle, point, out) === SUCCESS;
	}

	/** Where the reference at `pointer` is, with its row counted from the start of the history. */
	#placeOf(pointer: number): ViewCell | undefined {
		const ghostty = this.#ghostty;
		const result = ghostty.call(
			"ghostty_terminal_point_from_grid_ref",
			this.#vt.handle,
			pointer,
			SCREEN,
			this.#memory,
		);
		if (result !== SUCCESS) return undefined;
		const view = ghostty.view();
		return {
			column: view.getUint16(this.#memory + ghostty.field("GhosttyPointCoordinate", "x"), true),
			row: view.getUint32(this.#memory + ghostty.field("GhosttyPointCoordinate", "y"), true),
		};
	}
}

/** The cell under `at`; beside the grid it is outside of it. */
export function cellAt({ x, y, cellWidth, cellHeight }: GridPoint): ViewCell {
	return { column: Math.floor(x / cellWidth), row: Math.floor(y / cellHeight) };
}
