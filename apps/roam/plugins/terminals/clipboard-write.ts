// The writes of one terminal to the clipboard, and how the last one stands: what a person selected, and what a program
// writes (OSC 52). A browser can refuse a write (no press just before, a page without the focus); the text then waits
// for a press of Copy, whose own write the browser takes.

/** How the last write stands. */
export type CopyStatus =
	| { readonly kind: "none" }
	| { readonly kind: "copied" }
	| { readonly kind: "refused"; readonly text: string };

/** How long the "Copied" sign stays on screen (ms). */
const COPIED_MS = 1_200;

const NONE: CopyStatus = { kind: "none" };
const COPIED: CopyStatus = { kind: "copied" };

/** Writes to the clipboard and tells `onStatus` how that goes. */
export class ClipboardWrite {
	readonly #onStatus: (status: CopyStatus) => void;
	#status = NONE;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** Counts what makes an answer of the browser stale. */
	#turn = 0;

	constructor(onStatus: (status: CopyStatus) => void) {
		this.#onStatus = onStatus;
	}

	/** Writes `text`; refused, it is kept for `retry`. */
	write(text: string): void {
		void this.#write(text, () => false);
	}

	/** Writes the refused text, inside a press: also in the older way, which some browsers take there. */
	retry(): void {
		if (this.#status.kind !== "refused") return;
		const { text } = this.#status;
		void this.#write(text, () => execCommandCopy(text));
	}

	/** The browser copied by its own Copy. */
	copied(): void {
		this.#turn += 1;
		this.#show(COPIED);
	}

	/** Forgets the refused text and a write under way. */
	clear(): void {
		this.#turn += 1;
		this.#show(NONE);
	}

	async #write(text: string, inOlderWay: () => boolean): Promise<void> {
		const turn = ++this.#turn;
		if (this.#status.kind === "refused") this.#show(NONE);
		// Only a secure page has a clipboard.
		const clipboard = navigator.clipboard as Clipboard | undefined;
		const isWritten =
			clipboard === undefined
				? execCommandCopy(text)
				: await clipboard.writeText(text).then(
						() => true,
						() => turn === this.#turn && inOlderWay(),
					);
		if (turn === this.#turn) this.#show(isWritten ? COPIED : { kind: "refused", text });
	}

	#show(status: CopyStatus): void {
		clearTimeout(this.#timer);
		if (status.kind === "copied") this.#timer = setTimeout(() => this.#show(NONE), COPIED_MS);
		if (status.kind === "none" && this.#status.kind === "none") return;
		this.#status = status;
		this.#onStatus(status);
	}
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
