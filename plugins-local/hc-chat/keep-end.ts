// The scroller of a thread: it follows its end while the reader is there, and else stays where the reader scrolled.

import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";

/** Within this many pixels of the end, the reader is at the end. */
const AT_END = 4;

/** Whether the browser itself keeps the reader's row where rows above it change. */
const ANCHORS = typeof CSS === "undefined" || CSS.supports("overflow-anchor", "auto");

/** What the thread's view uses. */
export type KeptEnd = {
	readonly scroller: RefObject<HTMLDivElement | null>;
	readonly content: RefObject<HTMLDivElement | null>;
	/** Whether the reader is away from the end. */
	readonly away: boolean;
	/** Answers whether the reader scrolled up. */
	readonly onScroll: () => boolean;
	/** The reader opens or closes something: it stays in place. */
	readonly letGo: () => void;
	readonly toEnd: () => void;
	/** Before older rows are asked for. */
	readonly beforeOlder: () => void;
	/** The `ref` of each row: one that was laid out is left out while it is off the screen (`row-view.module.css`). */
	readonly mounted: (element: HTMLElement | null) => (() => void) | undefined;
};

/** Where `row` stands in what `element` scrolls: the reader's own scrolling does not change it. */
const placeOf = (row: Element, element: HTMLElement) => row.getBoundingClientRect().top + element.scrollTop;

const left = (element: HTMLElement) => element.scrollHeight - element.scrollTop - element.clientHeight;

/** At the very start Chromium keeps no row: one pixel below it does. */
function leaveStart(element: HTMLElement): void {
	if (element.scrollTop === 0) element.scrollTop = 1;
}

/**
 * Keeps the end or the reader's place. `oldest` is the key of the first row, `shown` the list of all that shows, and `below`
 * what decides the height of the part below the scroller: each another object after each change.
 */
export function useKeepEnd(oldest: string | undefined, shown: unknown, below: unknown): KeptEnd {
	const scroller = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	/** Changed by `follow` only. */
	const following = useRef(true);
	/** How `look` left the page: the position, and the heights of the scroller and of all that it scrolls. */
	const last = useRef({ top: 0, height: 0, all: 0 });
	/** While older rows are on their way: the first row before them, and its place, for a browser that keeps no row. */
	const kept = useRef<{ readonly row: Element; readonly place: number } | undefined>(undefined);
	/** `oldest` at the last change of `shown`. */
	const first = useRef(oldest);
	const [away, setAway] = useState(false);
	/** The rows on the page that are not marked yet. A covered thread marks none, and rows come and go there too. */
	const fresh = useRef<Set<HTMLElement>>(new Set());
	const mounted = useCallback((element: HTMLElement | null) => {
		// Only React's type has null: a ref that gives back a cleanup is never called with it.
		if (element === null) return undefined;
		fresh.current.add(element);
		return () => {
			fresh.current.delete(element);
		};
	}, []);

	/**
	 * While the end is followed the browser keeps no row (as the style sheet starts): it would move the page up with a row
	 * above that gets smaller, and that looks like a move of the reader.
	 */
	const follow = useCallback((element: HTMLElement, on: boolean) => {
		if (following.current === on) return;
		following.current = on;
		element.style.overflowAnchor = on ? "none" : "auto";
	}, []);

	const note = useCallback((element: HTMLElement) => {
		last.current = { top: element.scrollTop, height: element.clientHeight, all: element.scrollHeight };
	}, []);

	const writeEnd = useCallback(
		(element: HTMLElement) => {
			element.scrollTop = element.scrollHeight;
			note(element);
		},
		[note],
	);

	/**
	 * Finds out whether the reader left the end or came back, and answers whether the end is followed. If it is, the page is
	 * at its end after this, in whatever order rows, scroll events and sizes come: nobody else has to write it.
	 */
	const look = useCallback(
		(element: HTMLElement): boolean => {
			// Another view or page covers the thread: without a height each place is the end, and the reader's own must stay.
			if (element.clientHeight === 0) return following.current;
			const followed = following.current;
			const below = left(element);
			// A scroll event tells no cause, and new rows can stand below before it comes: only a place above the last one is a
			// move away. The browser itself moves up only to an end that came nearer: with smaller rows, which are looked at
			// before others come, or with a taller scroller, which is taken off here.
			const up = last.current.top - element.scrollTop - Math.max(0, element.clientHeight - last.current.height);
			// Less than a pixel is rounding, and nobody scrolls in a tab in the background. Within `AT_END` a move up is still the
			// reader who leaves, and only a move down is the reader who comes back: this also runs for one who rests there.
			const on = below < 1 || (followed ? up < 1 || document.hidden : up < 0 && below <= AT_END);
			follow(element, on);
			setAway(!on);
			if (!on) {
				// The reader can come to the very start while older rows are on their way.
				if (kept.current !== undefined) leaveStart(element);
				note(element);
				return false;
			}
			const { height, all } = last.current;
			// Nothing grew: no write, so that the small steps up of a slow finger add up.
			const rests = followed && up < 1 && element.clientHeight === height && element.scrollHeight === all;
			if (!rests) writeEnd(element);
			return true;
		},
		[follow, note, writeEnd],
	);

	// Every change of a size: new rows, a text that grows, the notices below, the window.
	useLayoutEffect(() => {
		const element = scroller.current;
		const inner = content.current;
		if (element === null || inner === null) return;
		let frame = 0;
		/** The fresh rows that were laid out. */
		let laidOut: readonly HTMLElement[] = [];
		const mark = () => {
			frame = 0;
			const batch = laidOut;
			laidOut = [];
			// Covered meanwhile: they stay fresh, and are marked when the thread shows again.
			if (element.clientHeight === 0) return;
			for (const row of batch) {
				row.dataset.seen = "";
				fresh.current.delete(row);
			}
			// A row that grew in this frame has the height that the browser remembers until it is drawn, and the page moves up.
			if (following.current) look(element);
		};
		const observer = new ResizeObserver(() => {
			if (element.clientHeight === 0) return;
			look(element);
			// A new row comes by here, laid out. Where as much went as came the height is the same, and it waits for the next
			// change. Two frames on the browser surely remembers its height. A row that mounts in between waits for its own layout.
			laidOut = [...fresh.current];
			if (laidOut.length > 0 && frame === 0)
				frame = requestAnimationFrame(() => {
					frame = requestAnimationFrame(mark);
				});
		});
		observer.observe(element);
		observer.observe(inner);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}, [look]);

	// After each change of what shows, before the next one and before the page is drawn: where as many pixels come as went,
	// no size changes that the observer could tell. The same goes for the part below: a box that leaves makes the scroller
	// taller and moves the page up, and the card that comes next takes that height again. And before the view looks whether the start is near: at the top of a new
	// chat it would ask for older rows.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when what shows changed
	useLayoutEffect(() => {
		const element = scroller.current;
		let before: typeof kept.current;
		if (first.current !== oldest) {
			before = kept.current;
			kept.current = undefined;
			first.current = oldest;
		}
		if (element === null) return;
		const followed = following.current;
		// What `letGo` holds is not looked at before it opened.
		if (followed && look(element)) return;
		// For a reader who left only just now the browser kept no row yet.
		if ((ANCHORS && !followed) || before === undefined || !before.row.isConnected) return;
		element.scrollTop += placeOf(before.row, element) - before.place;
	}, [oldest, shown, below, look]);

	return {
		scroller,
		content,
		away,
		onScroll: () => {
			const element = scroller.current;
			if (element === null) return false;
			// A late handoff button moves the scroll position down as the browser keeps the reader's row still.
			const up = element.scrollTop < last.current.top;
			return !look(element) && up;
		},
		letGo: () => {
			if (scroller.current !== null) follow(scroller.current, false);
		},
		toEnd: () => {
			const element = scroller.current;
			if (element === null) return;
			follow(element, true);
			writeEnd(element);
		},
		beforeOlder: () => {
			const element = scroller.current;
			const row = content.current?.querySelector("[data-hc-row]");
			if (element === null || row === null || row === undefined) return;
			// Who follows the end stays there.
			if (!following.current) leaveStart(element);
			kept.current = { row, place: placeOf(row, element) };
		},
		mounted,
	};
}
