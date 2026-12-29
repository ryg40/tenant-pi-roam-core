// The selection of one terminal and its copies. libghostty holds the selection (`vt-selection.ts`), so it covers the
// history and follows its text while output goes on; the mouse makes it (`selection-input.ts`), or a finger in the
// browser (`browser-selection.ts`). It ends as the person types or presses elsewhere. The end of a selection with the
// mouse copies it (`copy-switch.ts`), as do the keys, the menu and the browser's own Copy; until one did, the page offers
// it. On Linux it is the primary selection too. A press on output leaves the field without the focus for a person who only
// watches, and a finger's for everyone: the keys that come then are taken here.

import { BrowserSelection } from "./browser-selection.ts";
import { ClipboardWrite, type CopyStatus } from "./clipboard-write.ts";
import type { Ghostty, VtTerminal } from "./ghostty.ts";
import { touchScreenNow } from "./key-row.tsx";
import type { TerminalAccess } from "./own.ts";
import { isApple, isLinux } from "./platform.ts";
import type { Screen } from "./screen.ts";
import { SelectionInput } from "./selection-input.ts";
import { type ShownSelection, VtSelection } from "./vt-selection.ts";

/** What selection copy interacts with in one terminal session. */
export type SelectionCopyOptions = {
	readonly access: TerminalAccess;
	readonly area: HTMLElement;
	/** The element that the rows are drawn in. */
	readonly content: HTMLElement;
	readonly field: HTMLTextAreaElement;
	readonly screen: Screen;
	/** Draws waiting output, so that the rows on the screen are the terminal's; whether they are. */
	readonly settle: () => boolean;
	/** Draws at the next frame. */
	readonly draw: () => void;
	/** Scrolls the rows shown by `rows` (up is negative). */
	readonly scroll: (rows: number) => void;
	readonly takes: (event: KeyboardEvent) => boolean;
	readonly onCaretMoved: () => void;
	/** Whether the end of a selection with the mouse copies it. */
	readonly copyOnSelect: () => boolean;
	/** Something is selected now, or nothing any more. */
	readonly onSelected: (isSelected: boolean) => void;
	/** Nothing copied the selected output yet, so the page offers it, or it doesn't any more. */
	readonly onCopyOffered: (isOffered: boolean) => void;
	/** Makes `text` the primary selection of Linux, with the focus in the field. */
	readonly offerPrimary: (text: string) => void;
	readonly onStatus: (status: CopyStatus) => void;
};

/** Keys that only modify others. */
const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** The selection of one terminal. Make it after the area's `PointerInput`, whose presses it leaves to the program. */
export class SelectionCopy {
	readonly #options: SelectionCopyOptions;
	readonly #over = new AbortController();
	readonly #browser: BrowserSelection;
	readonly #mouse: SelectionInput;
	readonly #clipboard: ClipboardWrite;
	/** The selection of the terminal shown. */
	#selection: VtSelection | undefined;
	#isSelected = false;
	#offersCopy = false;
	/** Whether the last press of a copy key copied: its repeats are no keys of the program either. */
	#copiedByKey = false;
	#hidden = false;

	constructor(options: SelectionCopyOptions) {
		this.#options = options;
		const { access, area, content, field, screen, settle } = options;
		this.#clipboard = new ClipboardWrite((status) => options.onStatus(status));
		this.#browser = new BrowserSelection(screen);
		this.#mouse = new SelectionInput(area, {
			selection: () => (settle() ? this.#selection : undefined),
			scroll: options.scroll,
			screen,
			content,
			onPress: () => {
				this.#browser.drop();
				// Now, so that a program that copies on release (OSC 52) finds the page with the focus.
				if (access === "use") field.focus({ preventScroll: true });
			},
			onChanged: () => this.#changed(),
			onSelected: () => {
				const text = this.#text();
				this.#offerPrimary(text);
				if (text.trim() === "") return;
				if (options.copyOnSelect()) this.#clipboard.write(text);
				else this.#offerCopy(true);
			},
		});
	}

	/** Starts listening for the keys, the browser's selection and its Copy. */
	start(): void {
		const { area } = this.#options;
		const { signal } = this.#over;
		area.addEventListener(
			"pointerdown",
			(event) => {
				// A tap ends what is selected; the browser itself ends what a finger selected in it.
				if (event.pointerType === "touch" && !this.#browser.isTaken) this.clear();
			},
			{ signal, capture: true },
		);
		// Before the field, which leaves the keys with Cmd to the browser.
		area.addEventListener("keydown", (event) => this.#selectionKey(event) && event.preventDefault(), {
			signal,
			capture: true,
		});
		document.addEventListener("selectionchange", () => this.#followBrowser(), { signal });
		document.addEventListener("copy", (event) => this.#onCopy(event), { signal });
		// Without a selection of its own the browser offers no Copy, unless the page says that it has something to copy.
		document.addEventListener("beforecopy", (event) => this.#copies() && event.preventDefault(), { signal });
		document.addEventListener("keydown", (event) => this.#onKeyBeside(event), { signal });
	}

	/** Stops all listeners and timers, and frees the selection: before the terminal it is in. */
	stop(): void {
		this.#hidden = true;
		this.#over.abort();
		this.#mouse.stop();
		this.#clipboard.clear();
		this.#free();
	}

	/** The terminal is hidden: ends a drag, and forgets the browser's selection and the notice. */
	hide(): void {
		this.#hidden = true;
		if (this.#mouse.isDragging) {
			this.#mouse.end();
			this.clear();
		}
		this.#browser.drop();
		this.#clipboard.clear();
	}

	/** The terminal shows again. */
	show(): void {
		this.#hidden = false;
		this.#options.draw();
	}

	/** The screen starts over in the new terminal `vt`: nothing is selected. Call `leave` before the last one is freed. */
	enter(ghostty: Ghostty, vt: VtTerminal): void {
		this.#selection = new VtSelection(ghostty, vt);
	}

	/** Lets go of the terminal shown, before it is freed. */
	leave(): void {
		this.#mouse.end();
		this.#browser.drop();
		this.#clipboard.clear();
		this.#free();
		this.#changed();
	}

	/** Whether anything is selected. */
	get isSelected(): boolean {
		return this.#isSelected;
	}

	/** Whether the mouse selects now, with its button down. */
	get isDragging(): boolean {
		return this.#mouse.isDragging;
	}

	/** The selected cells to draw: none while the browser shows what a finger selected. */
	shown(): ShownSelection | undefined {
		return this.#isSelected && !this.#browser.isTaken ? this.#selection?.shown() : undefined;
	}

	/** The rows were drawn: output can have ended the browser's selection, and a program what was selected. */
	drawn(): void {
		if (!this.#isSelected) return;
		if (this.#browser.isTaken && !this.#browser.stands) {
			// From here on the terminal shows it.
			this.#browser.drop();
			this.#options.draw();
		}
		if (this.#selection?.exists !== true) this.#changed();
	}

	/** Ends the selection: the person typed. */
	clear(): void {
		if (!this.#isSelected) return;
		this.#browser.drop();
		this.#selection?.clear();
		this.#changed();
	}

	/** Copies what is selected, inside a key or a press; `false`: nothing is. */
	copy(): boolean {
		const text = this.#text();
		if (text === "") return false;
		this.#offerCopy(false);
		this.#offerPrimary(text);
		this.#clipboard.write(text);
		return true;
	}

	/** Copies the refused text, inside a press. */
	retry(): void {
		this.#clipboard.retry();
	}

	/** Writes `text` of a program to the clipboard. */
	write(text: string): void {
		if (!this.#isHidden()) this.#clipboard.write(text);
	}

	/** Closes the notice of a refused write. */
	clearStatus(): void {
		this.#clipboard.clear();
	}

	#isHidden(): boolean {
		return this.#hidden || this.#options.area.closest("[data-pane-kept]") !== null;
	}

	#free(): void {
		this.#selection?.free();
		this.#selection = undefined;
	}

	/** The selected text, "" without one. */
	#text(): string {
		return this.#selection?.text() ?? "";
	}

	/**
	 * Makes `text` the primary selection of Linux. It focuses the field, which would bring up the keyboard of a touch
	 * screen, and would take the page's keys from a person who only watches.
	 */
	#offerPrimary(text: string): void {
		if (isLinux() && this.#options.access === "use" && !touchScreenNow()) this.#options.offerPrimary(text);
	}

	#offerCopy(isOffered: boolean): void {
		if (isOffered === this.#offersCopy) return;
		this.#offersCopy = isOffered;
		this.#options.onCopyOffered(isOffered);
	}

	/** Another text is selected, or none: a refused text is an older one then. */
	#changed(): void {
		const was = this.#isSelected;
		this.#isSelected = this.#selection?.exists ?? false;
		if (this.#isSelected) this.#clipboard.clear();
		if (this.#isSelected !== was) this.#options.onSelected(this.#isSelected);
		this.#offerCopy(false);
		if (this.#isSelected || was) this.#options.draw();
	}

	#selectAll(): void {
		this.#browser.drop();
		this.#selection?.selectAll();
		this.#changed();
		this.#offerCopy(this.#isSelected);
	}

	/**
	 * Takes the keys of the selection, as in Herdr: Ctrl+Insert, and Cmd+C on a Mac or Ctrl+Shift+C elsewhere, copy what
	 * is selected and end the selection, so the next press goes to the program. Cmd+A on a Mac selects the screen and its
	 * whole history.
	 */
	#selectionKey(event: KeyboardEvent): boolean {
		if (event.altKey || this.#isHidden()) return false;
		const { ctrlKey, shiftKey, metaKey, code } = event;
		const isCmd = isApple() && metaKey && !ctrlKey && !shiftKey;
		const isCtrlShift = !isApple() && ctrlKey && shiftKey && !metaKey;
		if (((isCmd || isCtrlShift) && code === "KeyC") || (ctrlKey && !shiftKey && event.key === "Insert")) {
			if (event.repeat) return this.#copiedByKey;
			this.#copiedByKey = this.copy();
			if (this.#copiedByKey) this.clear();
			return this.#copiedByKey;
		}
		if (!isCmd || code !== "KeyA") return false;
		this.#selectAll();
		return true;
	}

	/** Takes what a finger selected in the browser as the terminal's selection, and ends it with it. */
	#followBrowser(): void {
		if (this.#isHidden()) return;
		this.#options.onCaretMoved();
		if (!this.#browser.exists) {
			if (this.#browser.isTaken) this.clear();
			return;
		}
		// Waiting output first: the browser's cells are those of the rows on the screen.
		if (this.#browser.stands || !this.#options.settle()) return;
		const cells = this.#browser.take();
		if (cells === undefined) return;
		this.#selection?.select(cells.start, cells.end);
		this.#changed();
		this.#offerCopy(this.#isSelected);
	}

	/** Whether the browser's Copy is this terminal's: a finger's menu, and the Edit menu of a window. */
	#copies(): boolean {
		if (this.#isHidden() || !this.#isSelected) return false;
		return this.#browser.isTaken || this.#options.area.contains(document.activeElement) || this.#isBesideField();
	}

	#onCopy(event: ClipboardEvent): void {
		if (event.clipboardData === null || !this.#copies()) return;
		event.preventDefault();
		event.clipboardData.setData("text/plain", this.#text());
		this.#offerCopy(false);
		this.#clipboard.copied();
	}

	/** A key while the focus is beside the field: a key of the selection, or it brings the focus back and is typed. */
	#onKeyBeside(event: KeyboardEvent): void {
		if (this.#isHidden() || event.defaultPrevented || !this.#isBesideField()) return;
		if (this.#selectionKey(event)) {
			event.preventDefault();
			return;
		}
		if (event.metaKey || MODIFIERS.has(event.key) || this.#options.access !== "use") return;
		if (event.isComposing || event.keyCode === 229 || event.key === "Dead" || event.key === "Unidentified") return;
		if (this.#options.takes(event)) return;
		const { field } = this.#options;
		field.focus({ preventScroll: true });
		// It doesn't bubble: the page's commands get the event itself.
		const { key, code, ctrlKey, shiftKey, altKey, metaKey, repeat } = event;
		const init = { key, code, ctrlKey, shiftKey, altKey, metaKey, repeat, cancelable: true };
		if (!field.dispatchEvent(new KeyboardEvent("keydown", init))) event.preventDefault();
	}

	/** Whether the focus is on the pane body around the terminal (or on nothing), where a press can leave it. */
	#isBesideField(): boolean {
		const around = this.#options.area.parentElement?.closest<HTMLElement>("[tabindex]") ?? document.body;
		return document.activeElement === around;
	}
}
