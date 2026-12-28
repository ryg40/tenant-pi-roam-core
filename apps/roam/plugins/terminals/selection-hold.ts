// Selected output in a terminal: the rows are not redrawn while it is selected, and it is copied as a terminal copies.
// A redraw replaces a changed row's spans, and a selection in them is gone (Chrome then also drops its handles and its
// Copy menu); so each change of the selection holds the rows for `SELECTION_HOLD_MS` more, and a selection that ends
// (Copy, a tap elsewhere) draws what arrived meanwhile at once.

/** Selected output stays drawn as it is for this long after the selection last changed, despite new output. */
const SELECTION_HOLD_MS = 15_000;

/** The selection over one terminal's `rows`; `onRelease` draws what the hold kept back. */
export class SelectionHold {
	readonly #rows: HTMLElement;
	readonly #onRelease: () => void;
	#held = false;
	#dragging = false;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(rows: HTMLElement, onRelease: () => void) {
		this.#rows = rows;
		this.#onRelease = onRelease;
	}

	/** Whether the rows are to stay as drawn now. */
	get held(): boolean {
		return this.#dragging || (this.#held && this.selection() !== undefined);
	}

	/** The document's selection, when it is a range over the output rows. */
	selection(): Range | undefined {
		const selection = window.getSelection();
		if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return undefined;
		const range = selection.getRangeAt(0);
		return range.intersectsNode(this.#rows) ? range : undefined;
	}

	/** Holds the rows while a mouse selection drag is under way, before the first character is crossed. */
	beginDrag(): void {
		clearTimeout(this.#timer);
		this.#dragging = true;
	}

	/** Ends the drag hold: keeps the normal hold when output is selected, else draws again at once. */
	endDrag(): void {
		if (!this.#dragging) return;
		this.#dragging = false;
		if (this.selection() !== undefined) this.changed();
		else {
			this.#held = false;
			this.#onRelease();
		}
	}

	/** The selection changed: hold the rows while it is over them, else draw again. */
	changed(): void {
		clearTimeout(this.#timer);
		if (this.selection() === undefined) {
			if (!this.#dragging) this.release();
			return;
		}
		this.#held = true;
		if (!this.#dragging) this.#timer = setTimeout(() => this.release(), SELECTION_HOLD_MS);
	}

	/** Draws again: the selection ended or expired, or the person typed, pasted or scrolled. */
	release(): void {
		clearTimeout(this.#timer);
		if (!this.#held && !this.#dragging) return;
		this.#held = false;
		this.#dragging = false;
		this.#onRelease();
	}

	/** Stops the hold's timer. */
	stop(): void {
		clearTimeout(this.#timer);
		this.#dragging = false;
		this.#held = false;
	}

	/** Whether `range` belongs to these rows (wholly inside, or anchored inside when dragged past the edge). */
	owns(range: Range): boolean {
		if (this.#rows.contains(range.commonAncestorContainer)) return true;
		const anchor = window.getSelection()?.anchorNode;
		return anchor !== null && anchor !== undefined && this.#rows.contains(anchor);
	}

	/**
	 * The selected output as a terminal copies it: a soft-wrapped line (a long command) as one line, without the blanks
	 * that fill each row to the terminal's width; `undefined` when nothing of these rows is selected.
	 */
	text(range: Range | undefined = this.selection()): string | undefined {
		if (range === undefined) return undefined;
		const rows = [...this.#rows.children].filter((row) => range.intersectsNode(row));
		const parts: { readonly text: string; readonly wrapped: boolean }[] = [];
		for (const row of rows) {
			const part = document.createRange();
			part.selectNodeContents(row);
			if (row.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset);
			if (row.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset);
			if (part.collapsed) continue;
			parts.push({ text: part.toString(), wrapped: row.hasAttribute("data-wrapped") });
		}
		if (parts.length === 0) return undefined;
		let text = "";
		for (const [index, part] of parts.entries()) {
			const last = index === parts.length - 1;
			if (part.wrapped && !last) text += part.text;
			else text += part.text.trimEnd() + (last ? "" : "\n");
		}
		return text;
	}

	/**
	 * Copies the selected output as a terminal does: a soft-wrapped line (a long command) as one line, without the
	 * blanks that fill each row to the terminal's width. Returns whether it handled the event.
	 */
	copy(event: ClipboardEvent): boolean {
		const range = this.selection();
		if (range === undefined || event.clipboardData === null || !this.owns(range)) return false;
		const text = this.text(range);
		if (text === undefined || text === "") return false;
		event.preventDefault();
		event.clipboardData.setData("text/plain", text);
		return true;
	}
}
