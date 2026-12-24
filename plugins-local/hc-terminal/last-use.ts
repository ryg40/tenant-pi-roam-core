// When the person used the page last. It is kept for the whole page and not by each terminal: the key that splits a view
// comes before the new terminal is there, and a page that shows only chats has no terminal that could hear it.

let last: number | undefined;

/** When the person pressed or let go of something on the page last (`performance.now()`); none before the first time. */
export function lastUse(): number | undefined {
	return last;
}

/** Follows the keys and presses of the page. A repeat of a held key is no new use. Answers its end. */
export function followUse(): () => void {
	const used = (event: Event) => {
		if (event instanceof KeyboardEvent && event.repeat) return;
		last = performance.now();
	};
	for (const type of USES) window.addEventListener(type, used, true);
	return () => {
		for (const type of USES) window.removeEventListener(type, used, true);
	};
}

/** Also the end of a press: it ends a drag, which changes the layout only then. */
const USES = ["keydown", "pointerdown", "pointerup"] as const;
