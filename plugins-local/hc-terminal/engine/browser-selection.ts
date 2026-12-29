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
		const cells = range && this.#screen.cellsOf(range);
		this.#taken = cells && range;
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

	/**
	 * The browser tells the ends in the rows only here: for a selection in a shadow root all else names its host. Chrome
	 * has this function since 137: without it the rows have no selection of the browser.
	 */
	#range(): StaticRange | undefined {
		const selection = window.getSelection();
		const range = selection?.getComposedRanges?.({ shadowRoots: [this.#screen.root] })[0];
		if (range === undefined || range.collapsed) return undefined;
		const began = selection?.direction === "backward" ? range.endContainer : range.startContainer;
		return this.#screen.rows.contains(began) ? range : undefined;
	}
}
