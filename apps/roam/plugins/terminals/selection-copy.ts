// Mouse selection copy, clipboard status and focus recovery after selecting output in a terminal. Twin of the
// selection-gesture and clipboard parts of plugins-local/hc-terminal/terminal-session.ts (always on, no OSC 52).

import type { TerminalAccess } from "./own.ts";
import type { SelectionHold } from "./selection-hold.ts";

/** Status of the last clipboard write from a terminal selection. */
export type CopyStatus =
	| { readonly kind: "none" }
	| { readonly kind: "copied" }
	| { readonly kind: "refused"; readonly text: string };

/** What selection copy interacts with in one terminal session. */
export type SelectionCopyOptions = {
	readonly access: TerminalAccess;
	readonly area: HTMLElement;
	readonly field: HTMLTextAreaElement;
	readonly hold: SelectionHold;
	readonly takes: (event: KeyboardEvent) => boolean;
	readonly onCaretMoved: () => void;
	readonly onStatus: (status: CopyStatus) => void;
};

/** How long the "Copied" sign stays on screen (ms). */
const COPIED_MS = 1_200;

/** Minimum pointer movement in CSS pixels that counts as a drag rather than a jittery click. */
const DRAG_SLOP = 2;

const COPY_NONE: CopyStatus = { kind: "none" };
const COPY_COPIED: CopyStatus = { kind: "copied" };

/** Keys that only modify others. */
const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** Snapshot of a Range's endpoints, used to tell a click inside an existing selection from a new selection. */
type RangeMark = {
	readonly startContainer: Node;
	readonly startOffset: number;
	readonly endContainer: Node;
	readonly endOffset: number;
};

/** One in-flight mouse selection gesture started inside this terminal's screen. */
type SelectionGesture = {
	readonly pointerId: number;
	readonly startX: number;
	readonly startY: number;
	moved: boolean;
	readonly before: RangeMark | undefined;
};

/** Copies mouse-selected terminal output when a gesture ends, shows status, and returns focus on the next key. */
export class SelectionCopy {
	readonly #options: SelectionCopyOptions;
	readonly #over = new AbortController();
	#gesture: SelectionGesture | undefined;
	#selectionMark: RangeMark | undefined;
	#status: CopyStatus = COPY_NONE;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#copyGen = 0;
	#hidden = false;
	#stopped = false;

	constructor(options: SelectionCopyOptions) {
		this.#options = options;
	}

	/** Starts listening for selection gestures, manual copies and typing after a selection. */
	start(): void {
		const { area } = this.#options;
		const { signal } = this.#over;
		// Shift+drag goes on from the caret, and from one in the field (or an earlier click) the browser selects no output.
		area.addEventListener(
			"pointerdown",
			(event) => {
				if (this.#isHidden()) return;
				if (event.shiftKey && this.#options.hold.selection() === undefined) getSelection()?.removeAllRanges();
			},
			{ signal, capture: true },
		);
		area.addEventListener("pointerdown", (event) => this.#pointerDown(event), { signal });
		window.addEventListener("pointermove", (event) => this.#pointerMove(event), { signal });
		window.addEventListener("mouseup", (event) => this.#mouseUp(event), { signal });
		window.addEventListener("pointercancel", () => this.#cancelGesture(), { signal });
		window.addEventListener("blur", () => this.#cancelGesture(), { signal });
		document.addEventListener("selectionchange", () => this.#selectionChanged(), { signal });
		document.addEventListener("copy", (event) => this.#onCopy(event), { signal });
		document.addEventListener("keydown", (event) => this.#onKey(event), { signal });
	}

	/** Stops all listeners and timers. */
	stop(): void {
		this.#stopped = true;
		this.#over.abort();
		this.#gesture = undefined;
		this.#selectionMark = undefined;
		this.clearStatus(false);
	}

	/** The terminal is hidden: cancels any drag in progress, forgets selection state and clears notices until `show`. */
	hide(): void {
		this.#hidden = true;
		this.#cancelGesture();
		this.#selectionMark = undefined;
		this.clearStatus();
	}

	/** The terminal shows again. */
	show(): void {
		this.#hidden = false;
		this.#selectionMark = undefined;
		this.clearStatus();
	}

	/** Resets in-flight drag, selection mark and refused copy notice when the terminal redraws from a fresh snapshot. */
	reset(): void {
		this.#cancelGesture();
		this.#selectionMark = undefined;
		this.clearRefused();
	}

	/** Copies the current selection owned by this terminal; returns whether anything was copied. */
	copy(): boolean {
		const range = this.#options.hold.selection();
		const text = this.#selectedText(range);
		if (text === undefined) return false;
		this.#selectionMark = snapshotRange(range);
		this.#writeClipboard(text, true);
		return true;
	}

	/** Leaves Shift+Insert to the browser to paste, and lets Ctrl+Insert / Ctrl+Shift+C copy an active selection. */
	clipboardKey(event: KeyboardEvent): boolean {
		if (event.key === "Insert" && event.shiftKey && !event.ctrlKey) return true;
		const copies = event.ctrlKey && (event.key === "Insert" || (event.shiftKey && event.code === "KeyC"));
		if (!copies || this.#options.hold.selection() === undefined) return false;
		return this.copy();
	}

	/** Copies the current selection if any, else the refused text, inside this button press. */
	retry(): void {
		const range = this.#options.hold.selection();
		const selected = this.#selectedText(range);
		const text = selected ?? (this.#status.kind === "refused" ? this.#status.text : undefined);
		if (text === undefined) return;
		if (selected !== undefined) this.#selectionMark = snapshotRange(range);
		this.#writeClipboard(text, true, true);
	}

	/** Clears a refused notice (for example when the terminal resets to a new snapshot). */
	clearRefused(): void {
		if (this.#status.kind === "refused") this.clearStatus();
	}

	/** Clears any displayed status notice and invalidates in-flight clipboard writes. */
	clearStatus(notify = true): void {
		this.#copyGen += 1;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		if (this.#status.kind === "none") return;
		this.#status = COPY_NONE;
		if (notify) this.#options.onStatus(COPY_NONE);
	}

	#isHidden(): boolean {
		return this.#stopped || this.#hidden || this.#options.area.closest("[data-pane-kept]") !== null;
	}

	#pointerDown(event: PointerEvent): void {
		if (this.#isHidden() || event.pointerType === "touch" || event.button !== 0 || event.defaultPrevented) return;
		this.#gesture = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			moved: false,
			before: snapshotRange(this.#options.hold.selection()),
		};
		this.#options.hold.beginDrag();
	}

	#pointerMove(event: PointerEvent): void {
		const gesture = this.#gesture;
		if (gesture === undefined || event.pointerId !== gesture.pointerId) return;
		if (!gesture.moved && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > DRAG_SLOP) {
			gesture.moved = true;
		}
	}

	#mouseUp(event: MouseEvent): void {
		const gesture = this.#gesture;
		if (gesture === undefined || event.button !== 0) return;
		this.#gesture = undefined;
		this.#options.hold.endDrag();
		if (this.#isHidden()) return;
		const moved =
			gesture.moved || Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > DRAG_SLOP;
		const isMultiClick = event.detail >= 2;
		const range = this.#options.hold.selection();
		if (range === undefined || !this.#options.hold.owns(range)) return;
		if (!moved && !isMultiClick && !(event.shiftKey && !sameRange(gesture.before, range))) return;
		if (!isMultiClick && sameRange(gesture.before, range)) return;
		const text = this.#options.hold.text(range);
		if (text === undefined || text.trim() === "") return;
		this.#selectionMark = snapshotRange(range);
		this.#writeClipboard(text, true);
	}

	#cancelGesture(): void {
		if (this.#gesture === undefined) return;
		this.#gesture = undefined;
		this.#options.hold.endDrag();
	}

	#selectionChanged(): void {
		if (this.#isHidden()) return;
		this.#options.onCaretMoved();
		this.#options.hold.changed();
		const range = this.#options.hold.selection();
		const owned = range !== undefined && this.#options.hold.owns(range);
		if (owned && !sameRange(this.#selectionMark, range)) {
			this.#selectionMark = snapshotRange(range);
			if (this.#status.kind === "refused") this.clearStatus();
			else this.#copyGen += 1;
		} else if (!owned) {
			this.#selectionMark = undefined;
		}
	}

	#onCopy(event: ClipboardEvent): void {
		if (this.#isHidden() || !this.#options.hold.copy(event)) return;
		this.#copyGen += 1;
		this.#showCopied();
	}

	/**
	 * Selecting output takes the focus from the field to its pane body (or document.body): the next key copies, or
	 * returns the focus to the field and reaches the program (only for a person with Use).
	 */
	#onKey(event: KeyboardEvent): void {
		if (this.#isHidden() || event.defaultPrevented) return;
		const focused = document.activeElement;
		const around = this.#options.area.parentElement?.closest<HTMLElement>("[tabindex]") ?? null;
		if (around !== null ? focused !== around : focused !== document.body) return;
		if (event.metaKey || MODIFIERS.has(event.key)) return;
		if (event.ctrlKey && (event.key === "Insert" || (event.shiftKey && event.code === "KeyC"))) {
			if (this.copy()) event.preventDefault();
			return;
		}
		if (this.#options.access !== "use") return;
		if (event.isComposing || event.keyCode === 229 || event.key === "Dead" || event.key === "Unidentified") return;
		if (this.#options.takes(event)) return;
		const { field } = this.#options;
		if (
			(event.shiftKey && event.key === "Insert" && !event.ctrlKey) ||
			(event.ctrlKey && event.shiftKey && event.code === "KeyV")
		) {
			field.focus({ preventScroll: true });
			return;
		}
		field.focus({ preventScroll: true });
		if (
			!field.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: event.key,
					code: event.code,
					ctrlKey: event.ctrlKey,
					shiftKey: event.shiftKey,
					altKey: event.altKey,
					metaKey: event.metaKey,
					repeat: event.repeat,
					cancelable: true,
				}),
			)
		)
			event.preventDefault();
	}

	#selectedText(range: Range | undefined): string | undefined {
		if (range === undefined || !this.#options.hold.owns(range)) return undefined;
		const text = this.#options.hold.text(range);
		return text === undefined || text === "" ? undefined : text;
	}

	#writeClipboard(text: string, inUserEvent: boolean, allowFallback = false): void {
		const gen = ++this.#copyGen;
		if (!allowFallback && this.#status.kind === "refused") {
			clearTimeout(this.#timer);
			this.#timer = undefined;
			this.#setStatus(COPY_NONE);
		}
		const clipboard = navigator.clipboard;
		if (clipboard?.writeText !== undefined) {
			void clipboard.writeText(text).then(
				() => {
					if (this.#stale(gen)) return;
					this.#showCopied();
				},
				() => {
					if (this.#stale(gen)) return;
					if (allowFallback && inUserEvent && execCommandCopy(text)) {
						this.#showCopied();
						return;
					}
					this.#showRefused(text);
				},
			);
			return;
		}
		if (inUserEvent && execCommandCopy(text)) {
			this.#showCopied();
			return;
		}
		this.#showRefused(text);
	}

	#stale(gen: number): boolean {
		return this.#isHidden() || gen !== this.#copyGen;
	}

	#showCopied(): void {
		clearTimeout(this.#timer);
		this.#setStatus(COPY_COPIED);
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			if (!this.#isHidden() && this.#status.kind === "copied") this.#setStatus(COPY_NONE);
		}, COPIED_MS);
	}

	#showRefused(text: string): void {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#setStatus({ kind: "refused", text });
	}

	#setStatus(status: CopyStatus): void {
		this.#status = status;
		this.#options.onStatus(status);
	}
}

function snapshotRange(range: Range | undefined): RangeMark | undefined {
	if (range === undefined) return undefined;
	return {
		startContainer: range.startContainer,
		startOffset: range.startOffset,
		endContainer: range.endContainer,
		endOffset: range.endOffset,
	};
}

function sameRange(mark: RangeMark | undefined, range: Range): boolean {
	return (
		mark !== undefined &&
		mark.startContainer === range.startContainer &&
		mark.startOffset === range.startOffset &&
		mark.endContainer === range.endContainer &&
		mark.endOffset === range.endOffset
	);
}

/**
 * Copies `text` via a one-shot capture `copy` listener and `execCommand("copy")`, falling back to a temporary
 * off-screen textarea when no DOM selection is active. Returns whether the browser wrote it.
 */
function execCommandCopy(text: string): boolean {
	if (typeof document.execCommand !== "function") return false;
	let wrote = false;
	const onCopy = (event: ClipboardEvent) => {
		if (event.clipboardData === null) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		event.clipboardData.setData("text/plain", text);
		wrote = true;
	};
	document.addEventListener("copy", onCopy, true);
	try {
		if (document.execCommand("copy") && wrote) return true;
		const prev = document.activeElement;
		const box = document.createElement("textarea");
		box.value = text;
		box.setAttribute("readonly", "");
		box.style.cssText = "position:fixed;inset-block-start:0;inset-inline-start:0;opacity:0;pointer-events:none;";
		document.body.append(box);
		try {
			box.select();
			return document.execCommand("copy") && wrote;
		} finally {
			box.remove();
			if (prev instanceof HTMLElement && prev.isConnected) prev.focus({ preventScroll: true });
		}
	} finally {
		document.removeEventListener("copy", onCopy, true);
	}
}
