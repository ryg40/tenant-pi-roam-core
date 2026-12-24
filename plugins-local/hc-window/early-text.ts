// What the person types for a new terminal, from the key that splits until the terminal takes keys: one object for one
// start. It takes text only: characters, Enter and Backspace. The first thing that is no text ends it, and so does
// everything that `keyboard.ts` ends it for. Then nothing of the text is typed anywhere, never a part of it: a command
// line without its middle can do harm.

import { appleDevice } from "@earendil-works/pi-roam/v1/web/kit";

/** How long the person waits at most, from the split to the terminal that takes keys. */
export const EARLY_MS = 10_000;

/** Keys that only modify others. */
export const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);

/** `waiting`: it takes text. `typed`: the terminal has the text. `dropped`: no terminal gets it. */
type Standing = "waiting" | "typed" | "dropped";

/** The text for the terminal of one start. */
export class EarlyText {
	/** The new terminal, once it is known. */
	address: string | undefined;
	/** Why the terminal did not start. */
	refusal: string | undefined;
	readonly #until = performance.now() + EARLY_MS;
	readonly #keys: KeyboardEventInit[] = [];
	/** The keys that were pressed as text, by their code: only their repeats are text. The key that splits can still be held. */
	readonly #pressed = new Set<string>();
	#lost = false;
	#standing: Standing = "waiting";

	/** Whether it waits for its terminal. After that, an answer about the start changes nothing. */
	get waiting(): boolean {
		return this.#standing === "waiting";
	}

	/** Whether the person waited too long. Asked, not only told by a timer: a page that slept wakes up later. */
	get late(): boolean {
		return performance.now() > this.#until;
	}

	/** Whether the person must hear that something was not typed. */
	get lost(): boolean {
		return this.#lost || this.#keys.length > 0;
	}

	/** Something of the person goes nowhere, also when no text waits. */
	lose(): void {
		this.#lost = true;
	}

	/** Takes a press when it is text, or the end of an earlier one. `false`: it is something else. */
	take(event: KeyboardEvent, isCommand: boolean): boolean {
		const { key, code, shiftKey, repeat } = event;
		if (repeat && !this.#pressed.has(code)) return true;
		if (!isText(event, isCommand)) return false;
		this.#pressed.add(code);
		this.#keys.push({ key, code, shiftKey, bubbles: true, cancelable: true });
		return true;
	}

	/** Types all of the text into the field of its terminal, in order. */
	typeInto(field: HTMLTextAreaElement): void {
		this.#standing = "typed";
		for (const init of this.#keys) {
			const key = init.key!;
			if (!field.dispatchEvent(new KeyboardEvent("keydown", init)) || NAMED.has(key)) continue;
			// A terminal takes a character from its field, where the browser puts it only for a real press.
			field.setRangeText(key, field.value.length, field.value.length, "end");
			field.dispatchEvent(new InputEvent("input", { data: key, inputType: "insertText" }));
		}
	}

	/** Ends it: no terminal gets the text. */
	drop(): void {
		this.#standing = "dropped";
	}
}

/** The keys with a name that are text. */
const NAMED: ReadonlySet<string> = new Set(["Enter", "Backspace"]);

/** `keyCode` of a press that an input method takes. */
const INPUT_METHOD_KEY = 229;

/** Whether a press only types. A character that needs AltGr, or Option on a Mac, is text when it is no command. */
function isText(event: KeyboardEvent, isCommand: boolean): boolean {
	const { key, ctrlKey, altKey, metaKey } = event;
	if (event.isComposing || event.keyCode === INPUT_METHOD_KEY || metaKey) return false;
	const altGraph = event.getModifierState("AltGraph");
	if (NAMED.has(key)) return !ctrlKey && !altKey && !altGraph;
	if ([...key].length !== 1) return false;
	if (!ctrlKey && !altKey && !altGraph) return true;
	// Windows tells AltGr as Ctrl with Alt too.
	return !isCommand && (altGraph ? ctrlKey === altKey : appleDevice() && altKey && !ctrlKey);
}
