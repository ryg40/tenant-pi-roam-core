// When the page gives the terminal its size. It does so when the person uses the page: as the terminal attaches, when
// the browser window gets the focus, on a press or a key in the terminal, and when the box changes. A page that the
// person does not use, because its window has no focus, takes nothing.
//
// Two pages that answered each size of hc would take it from each other without an end. But a size of another viewer
// shortly after a use of this page is no sign that the person went there: a Herdr window shows the same layout, and
// attaches and resizes by itself when the person splits a view here. So the page takes the size back one time for all
// that the person did so far, and a second time only after they did something more.

import type { Cells, PageMessage } from "./socket-protocol.ts";

type Tell = (message: Extract<PageMessage, { readonly type: "take" }>) => void;

/** How long the person did nothing in the terminal before their next key or press sends the size again. */
const PAUSE_MS = 1_000;

/** How long after a use of the page a size of another viewer is taken for the answer of that viewer to this use. */
const AFTER_USE_MS = 3_000;

/** How long no other size may come before the page takes the size back: a Herdr window attaches first and fits then. */
const SETTLE_MS = 400;

/** The size of one terminal on a page. */
export class SizeClaim {
	readonly #tell: Tell;
	readonly #inUse: () => boolean;
	readonly #lastUse: () => number | undefined;
	#box: Cells | undefined;
	/** Whether the person did something on the page after the last size that another viewer gave the terminal. */
	#acted = true;
	/** When the person used the terminal last and the size went out for it; none after a size of hc: it can be another's. */
	#sent: number | undefined;
	/** The last use of the page for which the size was taken back. */
	#answered: number | undefined;
	/** Takes the size back when no other size comes. */
	#back: ReturnType<typeof setTimeout> | undefined;

	/**
	 * `box`: the cells that fit the page; none: another view or page covers the terminal. `inUse`: whether the page's window
	 * has the focus. `lastUse`: when the person used the page last, as `performance.now()` tells it; none: no size is taken
	 * back.
	 */
	constructor(box: Cells | undefined, tell: Tell, inUse: () => boolean, lastUse: () => number | undefined) {
		this.#box = box;
		this.#tell = tell;
		this.#inUse = inUse;
		this.#lastUse = lastUse;
	}

	/** The size that the terminal gets when a link opens now; `null`: its own. */
	get wanted(): Cells | null {
		return this.#acted && this.#inUse() ? (this.#box ?? null) : null;
	}

	/** Whether `size` is the one of this page; no while the page does not know its own. */
	fits(size: Cells): boolean {
		return this.#box !== undefined && sameCells(size, this.#box);
	}

	/** Sets the initial box measured after layout settles, before the first `hello`, without sending `take`. */
	initial(box: Cells): void {
		this.#box = box;
	}

	/** The person did something on the page, maybe elsewhere than in this terminal: a new box counts again. */
	acted(): void {
		this.#acted = true;
	}

	/** The page's window got the focus. */
	focused(): void {
		this.#acted = true;
		this.#take();
	}

	/**
	 * The person pressed or typed in the terminal; a repeat of a held key is none of it. The size goes out also when the
	 * terminal has it as far as the page knows: another viewer can have taken it, and the news can be late. Not for each
	 * key: only for the first one after a pause, a new size or a change of the focus.
	 */
	used(): void {
		const now = performance.now();
		if (this.#sent === undefined || now - this.#sent > PAUSE_MS) this.#take();
		this.#sent = now;
	}

	/** The page's window lost the focus: the person may use another viewer now. */
	blurred(): void {
		this.#sent = undefined;
		clearTimeout(this.#back);
	}

	/**
	 * The box has another size. The terminal follows when the page is in use, but not after another viewer took the size
	 * from a person here.
	 */
	resized(box: Cells): void {
		if (this.#box !== undefined && sameCells(box, this.#box)) return;
		this.#box = box;
		if (this.#acted) this.#take();
	}

	/** Another view or page covers the terminal: it claims no size until it shows again (`resized`). */
	covered(): void {
		this.#box = undefined;
		this.#sent = undefined;
		clearTimeout(this.#back);
	}

	/** A new link shows the terminal. */
	attached(): void {
		this.#sent = undefined;
		if (this.#acted) this.#take();
	}

	/** hc told a new size: the one of this page, or that of another viewer, which maybe only answers a use of this page. */
	told(size: Cells): void {
		// Covered: the page takes its size when the terminal shows.
		if (this.#box === undefined) return;
		this.#acted = sameCells(size, this.#box);
		this.#sent = undefined;
		clearTimeout(this.#back);
		if (this.#acted || !this.#inUse()) return;
		const use = this.#lastUse();
		if (use === undefined || use === this.#answered || performance.now() - use > AFTER_USE_MS) return;
		const takeBack = () => {
			// Not the last use: a size that answers a later one can still come.
			this.#answered = use;
			this.#take();
		};
		this.#back = setTimeout(() => {
			// The person used the page meanwhile, and the other viewer may answer that too: the wait counts from that use.
			// Only one more wait: while the person types on, the size must still come back.
			const later = this.#lastUse() ?? use;
			if (later === use) takeBack();
			else this.#back = setTimeout(takeBack, Math.max(0, later + SETTLE_MS - performance.now()));
		}, SETTLE_MS);
	}

	/** The page shows the terminal no more. */
	stop(): void {
		clearTimeout(this.#back);
	}

	/** Also with the right size: hc gives the size of a viewer that never took it to the next one that attaches. */
	#take(): void {
		clearTimeout(this.#back);
		if (this.#box !== undefined && this.#inUse()) {
			this.#tell({ type: "take", ...this.#box });
			this.#sent = performance.now();
		}
	}
}

function sameCells(a: Cells, b: Cells): boolean {
	return a.cols === b.cols && a.rows === b.rows;
}
