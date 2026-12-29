// A terminal's keyboard: a hidden textarea that takes keys and text.
// Text is taken from what changes in the field, not from `keydown`: on Android every key of an on-screen keyboard
// arrives as keyCode 229, and the keyboard composes, corrects and deletes in the field (Gboard correcting "teh" to
// "the " sends two Backspaces and "he "). The field keeps what was typed since the last key that moved the cursor some
// other way (Enter, arrows, a paste), so the keyboard's idea of the text matches the field's; in a field kept empty the
// keyboard would delete and correct text the field never had, which sends nothing.

import { pastedFiles } from "./clipboard-read.ts";
import type { KeyInput } from "./ghostty.ts";
import { isApple, isWindows } from "./platform.ts";
import { type StickyModifiers, stickyKey, typedChange } from "./typed-change.ts";

/** What the keyboard sends through: the shown terminal's encoders, the socket, and the key row's sticky modifiers. */
export type KeyboardSink = {
	readonly encodeKey: (input: KeyInput) => Uint8Array | undefined;
	/** Sends typed bytes to the program (and brings the screen back to the bottom). */
	readonly send: (bytes: Uint8Array) => void;
	/** Sends pasted text, as the program wants it (bracketed when it asked). */
	readonly paste: (text: string) => void;
	/** Sends files of a paste to the terminal's machine, and types their paths. */
	readonly files: (files: readonly File[]) => void;
	/**
	 * Ctrl+V on a Mac, where the browser gives no paste for it: whether the page reads the clipboard itself, and then
	 * sends a picture of it, or else `bytes`, the key.
	 */
	readonly readPicture: (bytes: Uint8Array) => boolean;
	/** The key row's modifiers for this key; asking takes them (they apply once). */
	readonly modifiers: () => StickyModifiers;
	/** Whether a command takes `event` from the field (`useCommandTakes`): the field then leaves it to the dispatcher. */
	readonly takes: (event: KeyboardEvent) => boolean;
};

/** A long line in the field starts over once nothing is composed, so the field stays small. */
const FIELD_MAX = 500;

/** Ctrl+V goes to the program when no paste came for so long. A browser gives it before the next event. */
const PASTE_KEY_MS = 50;

const ESC = 0x1b;

const encoder = new TextEncoder();

/** Keys that only modify others. */
const MODIFIER_KEYS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/**
 * A Ctrl+V that is down: it waits for the browser's paste, which tells whether there is a picture (`asked`), the program
 * has the key (`sent`), or the program gets something else in place of it and of its repeats (`taken`).
 */
type PasteKey = {
	readonly code: string;
	/** Gives the program the key. */
	readonly send: () => void;
	readonly late: ReturnType<typeof setTimeout> | undefined;
	state: "asked" | "sent" | "taken";
};

/** The keyboard of one terminal view, on its hidden `field`. */
export class KeyboardInput {
	readonly #field: HTMLTextAreaElement;
	readonly #sink: KeyboardSink;
	/** The field's text the terminal got, its cursor after it. */
	#typed = "";
	#composing = false;
	#pasteKey: PasteKey | undefined;
	readonly #removers: (() => void)[] = [];

	constructor(field: HTMLTextAreaElement, sink: KeyboardSink) {
		this.#field = field;
		this.#sink = sink;
		// Native events: React's `onBeforeInput` is a polyfill without `inputType`.
		this.#on("keydown", (event) => this.#keydown(event as KeyboardEvent));
		this.#on("keyup", (event) => {
			if ((event as KeyboardEvent).code === this.#pasteKey?.code) this.#endPasteKey();
		});
		// Without the focus the field does not see a key come up.
		this.#on("blur", () => this.#endPasteKey());
		this.#on("beforeinput", (event) => this.#beforeInput(event as InputEvent));
		this.#on("input", () => this.#changed());
		this.#on("compositionstart", () => {
			this.#composing = true;
		});
		this.#on("compositionend", () => {
			this.#composing = false;
			this.#changed();
		});
		// Wherever the terminal's cursor is now, the field starts empty.
		this.#on("focus", () => this.clear());
		this.#on("paste", (event) => {
			event.preventDefault();
			const data = (event as ClipboardEvent).clipboardData;
			const text = data?.getData("text/plain") ?? "";
			const key = this.#pasteKey;
			const files = data === null ? [] : pastedFiles(data);
			// The paste of a Ctrl+V: without a picture it is a key of the program, but on Windows it pastes a text.
			if (key !== undefined && key.state !== "taken") {
				if (files.length === 0 && !(isWindows() && text !== "" && key.state === "asked"))
					return this.#sendPasteKey();
				clearTimeout(key.late);
				key.state = "taken";
			}
			if (files.length > 0) this.#sink.files(files);
			else this.paste(text);
		});
	}

	/** Removes the field's listeners. */
	stop(): void {
		clearTimeout(this.#pasteKey?.late);
		this.#pasteKey = undefined;
		for (const remove of this.#removers) remove();
	}

	/** A key from the key row, with its modifiers. */
	key(input: KeyInput): void {
		const bytes = this.#sink.encodeKey(input);
		if (bytes !== undefined) this.#sink.send(bytes);
		this.clear();
	}

	/** Pasted text. */
	paste(text: string): void {
		this.#sink.paste(text);
		this.clear();
	}

	/**
	 * Selects `text` in the field for a moment, inside a press: only by that a page writes the primary selection of Linux.
	 * A key that comes before the field is empty again replaces the text, so it is typed as each other.
	 */
	offerPrimary(text: string): void {
		this.clear();
		// Before the text is there: a text that is selected as the focus comes is not written.
		this.#field.focus({ preventScroll: true });
		this.#field.value = text;
		this.#field.select();
		setTimeout(() => this.clear());
	}

	/** Empties the field: the terminal's cursor moved some other way than typing into it. */
	clear(): void {
		this.#typed = "";
		if (this.#field.value !== "") this.#field.value = "";
	}

	/**
	 * The field's cursor moved without typing (Gboard's space bar slide): the terminal's cursor moves as far, and the
	 * field starts over empty, so further slides arrive as arrow keys.
	 */
	caretMoved(): void {
		const field = this.#field;
		if (document.activeElement !== field || this.#composing || field.value !== this.#typed) return;
		const { selectionStart, selectionEnd, value } = field;
		if (selectionStart !== selectionEnd || selectionEnd === value.length) return;
		const left = [...value.slice(selectionEnd)].length;
		const arrow = this.#sink.encodeKey({ code: "ArrowLeft", key: "ArrowLeft" });
		if (arrow !== undefined) this.#sink.send(repeat(arrow, left));
		this.clear();
	}

	#on(type: string, listener: (event: Event) => void): void {
		this.#field.addEventListener(type, listener);
		this.#removers.push(() => this.#field.removeEventListener(type, listener));
	}

	/** Typed text; the key row's Ctrl or Alt applies to a single character (`modified`). */
	#encodeText(text: string): { readonly bytes: Uint8Array; readonly modified: boolean } {
		const key = stickyKey(text, this.#sink.modifiers());
		const bytes = key === undefined ? undefined : this.#sink.encodeKey(key);
		return bytes === undefined ? { bytes: encoder.encode(text), modified: false } : { bytes, modified: true };
	}

	/** Sends what changed in the field. */
	#changed(): void {
		const value = this.#field.value;
		const { deleted, inserted } = typedChange(this.#typed, value);
		this.#typed = value;
		const parts: Uint8Array[] = [];
		const backspace = deleted > 0 ? this.#sink.encodeKey({ code: "Backspace", key: "Backspace" }) : undefined;
		if (backspace !== undefined) parts.push(repeat(backspace, deleted));
		let modified = false;
		if (inserted !== "") {
			const text = this.#encodeText(inserted);
			parts.push(text.bytes);
			modified = text.modified;
		}
		if (parts.length > 0) this.#sink.send(joined(parts));
		// Ctrl+C typed with the key row's Ctrl leaves no "c" on the line, and Enter ends it.
		if (modified || inserted.includes("\r") || (!this.#composing && value.length > FIELD_MAX)) this.clear();
	}

	#keydown(event: KeyboardEvent): void {
		if (this.#isTakenRepeat(event)) {
			event.preventDefault();
			return;
		}
		if (event.isComposing || event.keyCode === 229 || event.key === "Dead" || event.key === "Unidentified") return;
		// A key of the selection (`selection-copy.ts`).
		if (event.defaultPrevented) return;
		// The browser's own paste: Cmd+V, Shift+Insert, and Ctrl+Shift+V where that isn't Cmd+V's.
		const { ctrlKey, shiftKey, altKey, metaKey, code } = event;
		const isCommandC = metaKey && code === "KeyC" && !ctrlKey && !altKey && !shiftKey;
		if (metaKey && !isCommandC) return;
		if (shiftKey && !altKey && ((ctrlKey && code === "KeyV" && !isApple()) || (!ctrlKey && event.key === "Insert")))
			return;
		// A modifier alone sends nothing and leaves the key row's sticky ones for the next key.
		if (MODIFIER_KEYS.has(event.key)) return;
		const named = event.key.length > 1;
		const sticky = this.#sink.modifiers();
		// macOS types characters with Option: it is Alt only for keys that type nothing.
		const alt = (event.altKey && !(isApple() && !named)) || sticky.alt;
		const ctrl = event.ctrlKey || sticky.ctrl;
		// Plain characters arrive as text input, which also covers on-screen keyboards and input methods.
		if (!named && !ctrl && !alt && !isCommandC) return;
		// A key a command takes (Cmd+K's Ctrl+Shift+K, a key the person bound to the terminal's own commands) is the
		// dispatcher's: left alone, it runs the command, and the program never sees it.
		if (this.#sink.takes(event)) return;
		const bytes = this.#sink.encodeKey({
			code: event.code,
			key: event.key,
			shift: event.shiftKey,
			ctrl,
			alt,
			...(isCommandC ? { meta: true } : {}),
			repeat: event.repeat,
		});
		// Only a program that asked for the Kitty codes can tell Cmd+C from "c".
		if (bytes === undefined || (isCommandC && bytes[0] !== ESC)) return;
		const send = () => {
			this.#sink.send(bytes);
			this.clear();
		};
		if (isPasteKey(event)) {
			if (!isApple()) {
				// Left to the browser, whose paste tells what is in the clipboard.
				const late = setTimeout(() => this.#sendPasteKey(), PASTE_KEY_MS);
				this.#pasteKey = { code, send, late, state: "asked" };
				return;
			}
			if (this.#sink.readPicture(bytes)) {
				event.preventDefault();
				this.#pasteKey = { code, send, late: undefined, state: "taken" };
				return;
			}
		}
		event.preventDefault();
		send();
	}

	/** Gives the program the Ctrl+V that still waits for the browser's paste. */
	#sendPasteKey(): void {
		const key = this.#pasteKey;
		if (key?.state !== "asked") return;
		clearTimeout(key.late);
		key.state = "sent";
		key.send();
	}

	/** Another key, or the Ctrl+V came up: the program has the key by then, unless it gets something else. */
	#endPasteKey(): void {
		this.#sendPasteKey();
		this.#pasteKey = undefined;
	}

	/** Whether `event` repeats a Ctrl+V that was taken, and is no key either. Any other key ends the Ctrl+V. */
	#isTakenRepeat(event: KeyboardEvent): boolean {
		if (event.repeat && event.code === this.#pasteKey?.code && this.#pasteKey.state === "taken") return true;
		this.#endPasteKey();
		return false;
	}

	/**
	 * Enter from a keyboard whose `keydown` said nothing (keyCode 229) is a key, with the key row's Ctrl or Alt (taken);
	 * Backspace from such a keyboard with nothing before the field's cursor (the field emptied by a paste, an Enter, a
	 * moved cursor) deletes nothing there, so it is the key itself (a deletion in the field's text is the field's change,
	 * `#changed`); undo and redo change nothing.
	 */
	#beforeInput(event: InputEvent): void {
		switch (event.inputType) {
			case "insertLineBreak":
			case "insertParagraph": {
				event.preventDefault();
				const { ctrl, alt } = this.#sink.modifiers();
				this.key({ code: "Enter", key: "Enter", ctrl, alt });
				return;
			}
			case "deleteContentBackward": {
				const field = this.#field;
				if (field.selectionStart !== 0 || field.selectionEnd !== 0) return;
				event.preventDefault();
				this.key({ code: "Backspace", key: "Backspace" });
				return;
			}
			case "historyUndo":
			case "historyRedo":
				event.preventDefault();
				return;
		}
	}
}

/** Whether `event` is Ctrl+V pressed: by its letter, or by its place on a layout without Latin letters. */
function isPasteKey({ key, code, ctrlKey, shiftKey, altKey, repeat }: KeyboardEvent): boolean {
	if (!ctrlKey || shiftKey || altKey || repeat) return false;
	return key.toLowerCase() === "v" || (code === "KeyV" && key > "\x7f");
}

/** `bytes` `count` times over. */
function repeat(bytes: Uint8Array, count: number): Uint8Array {
	return joined(new Array<Uint8Array>(count).fill(bytes));
}

/** `parts` one after the other. */
function joined(parts: readonly Uint8Array[]): Uint8Array {
	const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		bytes.set(part, offset);
		offset += part.length;
	}
	return bytes;
}
