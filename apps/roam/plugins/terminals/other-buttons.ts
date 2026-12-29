// The right and the middle button in a terminal. The right one opens the page's menu, as in Herdr also over a program
// that uses the mouse; the browser keeps its own menu for a finger, with Shift, and for the menu key. The middle one
// pastes on Linux: the browser gives the primary selection, which a selection in a terminal is too (`selection-copy.ts`).

import { isApple, isLinux } from "./platform.ts";

/** What the buttons act on. */
export type OtherButtonsSink = {
	readonly field: HTMLTextAreaElement;
	/** Opens the page's menu at a point of the window; `false`: it has nothing to offer. */
	readonly menu: (at: { readonly x: number; readonly y: number }) => boolean;
	/** Whether the program gets the mouse. */
	readonly tracking: () => boolean;
	/** Whether the person types into the terminal. */
	readonly types: boolean;
};

/** Listens on `area` until the returned function is called. Before the program's mouse, which leaves these presses alone. */
export function otherButtons(area: HTMLElement, sink: OtherButtonsSink): () => void {
	const over = new AbortController();
	const first = { capture: true, signal: over.signal };
	area.addEventListener(
		"pointerdown",
		(event) => {
			if (event.pointerType === "touch") return;
			// Ctrl and the left button is the right button of a Mac.
			if (event.button === 2 || (isApple() && event.button === 0 && event.ctrlKey)) event.preventDefault();
			else if (event.button === 1 && isLinux() && sink.types) pressMiddle(event, sink);
		},
		first,
	);
	area.addEventListener(
		"contextmenu",
		(event) => {
			// A PointerEvent, but in browsers where it is still a MouseEvent, which has no `pointerType`.
			if ((event as Partial<PointerEvent>).pointerType === "touch" || event.shiftKey || event.target === sink.field)
				return;
			if (sink.menu({ x: event.clientX, y: event.clientY })) event.preventDefault();
		},
		first,
	);
	return () => over.abort();
}

function pressMiddle(event: PointerEvent, { field, tracking }: OtherButtonsSink): void {
	if (tracking() && !event.shiftKey) {
		// The click is the program's.
		holdBrowserPaste();
		return;
	}
	event.preventDefault();
	// The browser pastes the primary selection into the field that has the focus.
	field.focus({ preventScroll: true });
}

/** Holds back the paste of the primary selection that a browser on Linux gives for the middle button, until it is up. */
function holdBrowserPaste(): void {
	const over = new AbortController();
	const listen = { capture: true, signal: over.signal };
	const hold = (event: Event) => {
		event.preventDefault();
		event.stopImmediatePropagation();
	};
	window.addEventListener("paste", hold, listen);
	// The paste comes in the same task as the end of the press.
	window.addEventListener("pointerup", () => setTimeout(() => over.abort()), listen);
	window.addEventListener("keydown", () => over.abort(), listen);
}
