// A terminal's keyboard: a hidden textarea that takes keys and text.
// Text is taken from what changes in the field, not from `keydown`: on Android every key of an on-screen keyboard
// arrives as keyCode 229, and the keyboard composes, corrects and deletes in the field (Gboard correcting "teh" to
// "the " sends two Backspaces and "he "). The field keeps what was typed since the last key that moved the cursor some
// other way (Enter, arrows, a paste), so the keyboard's idea of the text matches the field's; in a field kept empty the
// keyboard would delete and correct text the field never had, which sends nothing.

import type { KeyInput } from "./ghostty.ts";
import { type StickyModifiers, stickyKey, typedChange } from "./typed-change.ts";
import type { TypedMeta } from "./typed-guess.ts";

/** What the keyboard sends through: the shown terminal's encoders, the socket, and the key row's sticky modifiers. */
export type KeyboardSink = {
	readonly encodeKey: (input: KeyInput) => Uint8Array | undefined;
	readonly encodePaste: (text: string) => Uint8Array | undefined;
	/** Sends input bytes to the program (and brings the screen back to the bottom). */
	readonly send: (bytes: Uint8Array, meta?: TypedMeta) => void;
	/** Whether the session runs local prediction and wants typed-input classification. */
	readonly wantsMeta?: () => boolean;
	/** Called when IME composition starts so any local prediction clears before composed text arrives. */
	readonly onCompose?: () => void;
	/** The key row's modifiers for this key; asking takes them (they apply once). */
	readonly modifiers: () => StickyModifiers;
	/** Whether a command takes `event` from the field (`useCommandTakes`): the field then leaves it to the dispatcher. */
	readonly takes: (event: KeyboardEvent) => boolean;
	/**
	 * Ctrl+V, in a browser that gives no paste for it: whether the page reads the clipboard itself, and then sends a
	 * picture of it, or else `bytes`, the key.
	 */
	readonly readsClipboard?: (bytes: Uint8Array) => boolean;
};

/**
 * The Ctrl+V that is down. `asked`: the browser's paste, which comes with it, tells whether there is a picture, and the
 * program has no key yet. `sent`: it has the key. `taken`: it gets a picture, or the page reads the clipboard.
 */
type PasteKey = {
	readonly code: string;
	readonly send: () => void;
	readonly late: ReturnType<typeof setTimeout> | undefined;
	state: "asked" | "sent" | "taken";
};

/** Ctrl+V goes to the program when no paste came for so long. A browser gives it before the next event. */
const PASTE_KEY_MS = 50;

/** A long line in the field starts over once nothing is composed, so the field stays small. */
const FIELD_MAX = 500;

/** macOS types characters with Option: it is Alt only for keys that type nothing. */
const APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Where Ctrl+V pastes a text, as in the Herdr app. */
const WINDOWS = typeof navigator !== "undefined" && /^Win/.test(navigator.platform);

const encoder = new TextEncoder();

const ESC = 0x1b;

/** Keys that only modify others. */
const MODIFIER_KEYS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** The keyboard of one terminal view, on its hidden `field`. */
export class KeyboardInput {
	readonly #field: HTMLTextAreaElement;
	readonly #sink: KeyboardSink;
	/** The field's text the terminal got, its cursor after it. */
	#typed = "";
	#composing = false;
	/** The keys that are down and were pressed in the field: the press of each, by its `code`. */
	readonly #pressed = new Map<string, KeyboardEvent>();
	#pasteKey: PasteKey | undefined;
	readonly #removers: (() => void)[] = [];

	constructor(field: HTMLTextAreaElement, sink: KeyboardSink) {
		this.#field = field;
		this.#sink = sink;
		// Native events: React's `onBeforeInput` is a polyfill without `inputType`.
		this.#on("keydown", (event) => this.#keydown(event as KeyboardEvent));
		this.#on("keyup", (event) => {
			const { code } = event as KeyboardEvent;
			this.#pressed.delete(code);
			if (this.#pasteKey?.code === code) this.#endPasteKey();
		});
		// Without the focus the field does not see a key come up.
		this.#on("blur", () => {
			this.#pressed.clear();
			this.#endPasteKey();
		});
		this.#on("beforeinput", (event) => this.#beforeInput(event as InputEvent));
		this.#on("input", () => this.#changed());
		this.#on("compositionstart", () => {
			this.#composing = true;
			this.#sink.onCompose?.();
		});
		this.#on("compositionend", () => {
			this.#composing = false;
			this.#changed(true);
		});
		// Wherever the terminal's cursor is now, the field starts empty.
		this.#on("focus", () => this.clear());
		this.#on("paste", (event) => {
			event.preventDefault();
			const text = (event as ClipboardEvent).clipboardData?.getData("text/plain") ?? "";
			// Without a picture Ctrl+V is a key of the program, but on Windows it pastes a text.
			const isKey = this.#pasteKey !== undefined && !(WINDOWS && text !== "" && this.#pasteKey.state === "asked");
			if (isKey) return this.#sendPasteKey();
			this.takePasteKey();
			this.paste(text);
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
		if (bytes !== undefined) this.#sink.send(bytes, this.#wantsMeta ? keyMeta(input) : undefined);
		this.clear();
	}

	/** Pasted text, as the program wants it (bracketed when it asked). */
	paste(text: string): void {
		const bytes = this.#sink.encodePaste(text);
		if (bytes !== undefined) this.#sink.send(bytes, this.#wantsMeta ? OTHER_META : undefined);
		this.clear();
	}

	/** Whether the browser's paste is that of a Ctrl+V: without a picture it is a key, and on Windows a text is pasted. */
	get pastesByKey(): boolean {
		return this.#pasteKey !== undefined;
	}

	/** The program gets a picture or a text for the Ctrl+V that is down, and not the key. */
	takePasteKey(): void {
		if (this.#pasteKey === undefined) return;
		clearTimeout(this.#pasteKey.late);
		this.#pasteKey.state = "taken";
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
		if (arrow !== undefined) this.#sink.send(repeat(arrow, left), this.#wantsMeta ? OTHER_META : undefined);
		this.clear();
	}

	get #wantsMeta(): boolean {
		return this.#sink.wantsMeta?.() ?? false;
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
	#changed(fromComposition = false): void {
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
		if (parts.length > 0)
			this.#sink.send(
				joined(parts),
				this.#wantsMeta ? changedMeta(deleted, inserted, modified, this.#composing || fromComposition) : undefined,
			);
		// Ctrl+C typed with the key row's Ctrl leaves no "c" on the line, and Enter ends it.
		if (modified || inserted.includes("\r") || (!this.#composing && value.length > FIELD_MAX)) this.clear();
	}

	#keydown(event: KeyboardEvent): void {
		if (!event.repeat) this.#pressed.set(event.code, event);
		else if (event.code !== "" && !sameControls(this.#pressed.get(event.code), event)) {
			this.#strayRepeat(event);
			return;
		}
		if (this.#pasteKey !== undefined && this.#keptRepeat(event)) return;
		if (event.isComposing || event.keyCode === 229 || event.key === "Dead" || event.key === "Unidentified") return;
		// The browser's own shortcuts: paste, select all. Cmd+C without a selection and Cmd+X are keys, and on a Mac
		// Ctrl+Shift+V too.
		const isCommandKey =
			event.metaKey && /^Key[CX]$/.test(event.code) && !event.ctrlKey && !event.altKey && !event.shiftKey;
		if (event.metaKey && !isCommandKey) return;
		if (event.ctrlKey && event.shiftKey && event.code === "KeyV" && !APPLE) return;
		// A modifier alone sends nothing and leaves the key row's sticky ones for the next key.
		if (MODIFIER_KEYS.has(event.key)) return;
		const named = event.key.length > 1;
		const sticky = this.#sink.modifiers();
		const alt = (event.altKey && !(APPLE && !named)) || sticky.alt;
		const ctrl = event.ctrlKey || sticky.ctrl;
		// Plain characters arrive as text input, which also covers on-screen keyboards and input methods.
		if (!named && !ctrl && !alt && !isCommandKey) return;
		// A key a command takes (Cmd+K's Ctrl+Shift+K, a key the person bound to the terminal's own commands) is the
		// dispatcher's: left alone, it runs the command, and the program never sees it.
		if (this.#sink.takes(event)) {
			// Its repeats are for a command too, also when this one goes away while the key is down. Shift+Insert is none.
			if (event.key !== "Insert" || !event.shiftKey || event.ctrlKey) this.#pressed.delete(event.code);
			return;
		}
		const keyInput: KeyInput = {
			code: event.code,
			key: event.key,
			shift: event.shiftKey,
			ctrl,
			alt,
			...(isCommandKey ? { meta: true } : {}),
			repeat: event.repeat,
		};
		const bytes = this.#sink.encodeKey(keyInput);
		// Only a program that asked for the Kitty codes can tell Cmd+C from "c", and Cmd+X from "x".
		if (bytes === undefined || (isCommandKey && bytes[0] !== ESC)) return;
		const send = () => {
			this.#sink.send(bytes, this.#wantsMeta ? keyMeta(keyInput) : undefined);
			this.clear();
		};
		if (!event.repeat && event.ctrlKey && isV(event) && !event.shiftKey && !event.altKey) {
			this.#pressPasteKey(event, bytes, send);
			return;
		}
		event.preventDefault();
		send();
	}

	/**
	 * Ctrl+V gives the program a picture or files of the clipboard, as Cmd+V does. Without them it is a key, but
	 * on Windows it pastes a text. The browser is asked by its own paste, which needs no permission and comes before the
	 * next event. On a Mac there is none.
	 */
	#pressPasteKey(event: KeyboardEvent, bytes: Uint8Array, send: () => void): void {
		const { code } = event;
		if (!APPLE) {
			const late = setTimeout(() => this.#sendPasteKey(), PASTE_KEY_MS);
			this.#pasteKey = { code, send, late, state: "asked" };
			return;
		}
		event.preventDefault();
		if (this.#sink.readsClipboard?.(bytes) !== true) {
			send();
			return;
		}
		this.clear();
		this.#pasteKey = { code, send, late: undefined, state: "taken" };
	}

	/** Gives the program the Ctrl+V that still waits for the browser's paste. */
	#sendPasteKey(): void {
		if (this.#pasteKey?.state !== "asked") return;
		clearTimeout(this.#pasteKey.late);
		this.#pasteKey.state = "sent";
		this.#pasteKey.send();
	}

	#endPasteKey(): void {
		this.#sendPasteKey();
		this.#pasteKey = undefined;
	}

	/** Whether `event` repeats a Ctrl+V whose picture is on its way. Any other key ends the Ctrl+V: it comes behind it. */
	#keptRepeat(event: KeyboardEvent): boolean {
		if (event.repeat && event.code === this.#pasteKey?.code) {
			this.#sendPasteKey();
			if (this.#pasteKey.state !== "taken") return false;
			event.preventDefault();
			return true;
		}
		this.#endPasteKey();
		return false;
	}

	/**
	 * A repeat of a key that was pressed elsewhere (Enter held on a link that gives the terminal the keyboard) or as
	 * another key (a command's Alt+= whose Alt came up first, now a plain "=") is not for the program: there each one
	 * could confirm a question. A command keeps its repeats, so a held key goes on from terminal to terminal.
	 * Shift+Insert pastes, and is no command although `takes` leaves it to the browser.
	 */
	#strayRepeat(event: KeyboardEvent): void {
		if (event.key === "Insert" || !this.#sink.takes(event)) event.preventDefault();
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

/**
 * Whether `repeat` has the Alt, Ctrl, Cmd and Shift of its `press`. For a plain character Shift may change: "A" goes on
 * as "a". For any other key it makes another key: Shift+Enter would go on as Enter.
 */
function sameControls(press: KeyboardEvent | undefined, repeat: KeyboardEvent): boolean {
	return (
		press !== undefined &&
		press.altKey === repeat.altKey &&
		press.ctrlKey === repeat.ctrlKey &&
		press.metaKey === repeat.metaKey &&
		(press.shiftKey === repeat.shiftKey ||
			(repeat.key.length === 1 && !repeat.altKey && !repeat.ctrlKey && !repeat.metaKey))
	);
}

/** Whether the key is the V of the browser's paste: by its letter, or by its place on a layout without Latin letters. */
function isV({ key, code }: KeyboardEvent): boolean {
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

const OTHER_META: TypedMeta = { kind: "other" };
const BACKSPACE_META: TypedMeta = { kind: "backspace" };

/** Classifies a discrete key event for local prediction. */
function keyMeta(input: KeyInput): TypedMeta {
	if (input.key === "Backspace" && !input.ctrl && !input.alt && !input.meta) return BACKSPACE_META;
	if (input.key === "Enter")
		return { kind: "enter", modified: Boolean(input.shift || input.ctrl || input.alt || input.meta) };
	return OTHER_META;
}

/** Classifies a field text change for local prediction (composition, sticky modifiers and multi-char edits never guess). */
function changedMeta(deleted: number, inserted: string, modified: boolean, composing: boolean): TypedMeta {
	if (modified || composing) return OTHER_META;
	if (deleted === 0 && inserted.length === 1) {
		if (inserted === "\r" || inserted === "\n") return { kind: "enter", modified: false };
		return { kind: "text", text: inserted };
	}
	if (deleted === 1 && inserted === "") return BACKSPACE_META;
	return OTHER_META;
}
