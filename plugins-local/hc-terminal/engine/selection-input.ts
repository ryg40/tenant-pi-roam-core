// The mouse that selects a terminal's output, with the rules of the Herdr app: a drag selects cells, a double click a
// word, a triple click a line, Shift and a click moves the end of what is selected, and a drag over the upper or lower
// edge scrolls and goes on through the history. While a program uses the mouse, only Shift selects. The browser itself
// selects nothing with the mouse: its selection ends when a row is drawn, and at the edge of the screen. A finger is the
// browser's (`browser-selection.ts`).

import type { Screen } from "./screen.ts";
import { cellAt, type GridPoint, REPEAT_MS, REPEAT_PIXELS, type VtSelection } from "./vt-selection.ts";

/** What the mouse selects in, and who hears of it. */
export type SelectionSink = {
	/** The selection of the terminal with the rows that are on the screen now: waiting output is drawn first. */
	readonly selection: () => VtSelection | undefined;
	/** Scrolls the rows shown by `rows` (up is negative). */
	readonly scroll: (rows: number) => void;
	readonly screen: Screen;
	/** The element that the rows are drawn in. */
	readonly content: HTMLElement;
	/** A press of the first button, also one that the program got: the terminal takes the keyboard. */
	readonly onPress: () => void;
	/** Another text is selected, or none. */
	readonly onChanged: () => void;
	/** The button came up, and what the person selected is whole. */
	readonly onSelected: () => void;
};

/** How often a drag beyond an edge scrolls, and by how many rows at most. */
const SCROLL_MS = 50;
const SCROLL_ROWS = 5;

/** The mouse of one terminal's selection, listening on its `area`. Make it after the area's `PointerInput`. */
export class SelectionInput {
	readonly #sink: SelectionSink;
	readonly #over = new AbortController();
	/** The drag under way: the pointer, its last place, and whether it moves the end of an older selection. */
	#drag: { readonly pointerId: number; x: number; y: number; readonly extends: boolean } | undefined;
	#scroll: ReturnType<typeof setInterval> | undefined;
	/** The last press, for a second one at the same place. */
	#last = { time: Number.NEGATIVE_INFINITY, x: 0, y: 0 };
	#isFinger = false;

	constructor(area: HTMLElement, sink: SelectionSink) {
		this.#sink = sink;
		const { signal } = this.#over;
		area.addEventListener("pointerdown", (event) => this.#down(event), { signal });
		area.addEventListener("pointermove", (event) => this.#move(event), { signal });
		area.addEventListener("pointerup", (event) => this.#up(event), { signal });
		area.addEventListener("pointercancel", () => this.end(), { signal });
		const selectStart = (event: Event) => this.#isFinger || event.preventDefault();
		sink.content.addEventListener("selectstart", selectStart, { signal });
		// One that starts in the rows does not leave their shadow root.
		sink.screen.root.addEventListener("selectstart", selectStart, { signal });
	}

	/** Whether the person selects now, with the button down. */
	get isDragging(): boolean {
		return this.#drag !== undefined;
	}

	/** Ends a drag as it is. */
	end(): void {
		clearInterval(this.#scroll);
		this.#drag = undefined;
	}

	/** Removes the listeners. */
	stop(): void {
		this.end();
		this.#over.abort();
	}

	#down(event: PointerEvent): void {
		this.#isFinger = event.pointerType === "touch";
		// Ctrl and a click is the right button of a Mac.
		if (this.#isFinger || event.button !== 0 || (event.ctrlKey && isApple())) return;
		const selection = this.#sink.selection();
		if (selection === undefined) return;
		const byProgram = event.defaultPrevented;
		// The browser would take the keyboard from the terminal's field.
		event.preventDefault();
		this.#sink.onPress();
		if (byProgram) {
			selection.clear();
			this.#sink.onChanged();
			return;
		}
		const { clientX: x, clientY: y, timeStamp: time, pointerId } = event;
		const isRepeat =
			time - this.#last.time <= REPEAT_MS && Math.hypot(x - this.#last.x, y - this.#last.y) <= REPEAT_PIXELS;
		this.#last = { time, x, y };
		this.end();
		this.#drag = { pointerId, x, y, extends: event.shiftKey && !isRepeat && selection.exists };
		const at = this.#gridPoint(this.#drag);
		if (this.#drag.extends) selection.extend(cellAt(at));
		else selection.press(at, time);
		this.#sink.content.setPointerCapture(pointerId);
		this.#scroll = setInterval(() => this.#scrollOn(), SCROLL_MS);
		this.#sink.onChanged();
	}

	#move(event: PointerEvent): void {
		const drag = this.#drag;
		if (drag === undefined || event.pointerId !== drag.pointerId) return;
		// The button came up where the page did not hear of it.
		if ((event.buttons & 1) === 0) {
			this.#up(event);
			return;
		}
		if (event.clientX === drag.x && event.clientY === drag.y) return;
		drag.x = event.clientX;
		drag.y = event.clientY;
		this.#select();
	}

	#up(event: PointerEvent): void {
		const drag = this.#drag;
		if (drag === undefined || event.pointerId !== drag.pointerId) return;
		this.end();
		const selection = this.#sink.selection();
		if (selection === undefined) return;
		if (!drag.extends) selection.release(this.#gridPoint({ x: event.clientX, y: event.clientY }));
		if (selection.exists) this.#sink.onSelected();
	}

	/** Selects up to the pointer. */
	#select(): void {
		const selection = this.#sink.selection();
		if (selection === undefined || this.#drag === undefined) return;
		const at = this.#gridPoint(this.#drag);
		if (this.#drag.extends) selection.extend(cellAt(at));
		else selection.drag(at);
		this.#sink.onChanged();
	}

	/** Beyond the upper or lower edge the rows go on, faster further out. */
	#scrollOn(): void {
		if (this.#drag === undefined) return;
		const { y, cellHeight } = this.#gridPoint(this.#drag);
		const height = this.#sink.screen.shownRows * cellHeight;
		const outside = y < 0 ? y : y >= height ? y - height + 1 : 0;
		if (outside === 0) return;
		this.#sink.scroll(Math.sign(outside) * Math.min(SCROLL_ROWS, Math.ceil(Math.abs(outside) / cellHeight)));
		this.#select();
	}

	#gridPoint({ x, y }: { readonly x: number; readonly y: number }): GridPoint {
		const box = this.#sink.content.getBoundingClientRect();
		const { width, height } = this.#sink.screen.shownCell;
		return { x: x - box.left, y: y - box.top, cellWidth: width, cellHeight: height };
	}
}

function isApple(): boolean {
	return /Mac|iPhone|iPad/.test(navigator.platform);
}
