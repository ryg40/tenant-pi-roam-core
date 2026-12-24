// The scroller of a thread: it follows its end while the reader is there, and else stays where the reader scrolled.

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** Within this many pixels of the end, the reader is at the end. */
const AT_END = 4;

/** Whether the browser itself keeps the reader's row where rows above it change. */
const ANCHORS = typeof CSS === "undefined" || CSS.supports("overflow-anchor", "auto");

/** What the thread's view uses. */
export type KeptEnd = {
	readonly scroller: RefObject<HTMLDivElement | null>;
	readonly content: RefObject<HTMLDivElement | null>;
	/** What floats over the end of the scroller. Its height is `--dock-size` in there. */
	readonly dock: RefObject<HTMLDivElement | null>;
	/** Whether the reader is away from the end. */
	readonly away: boolean;
	/** Answers whether the reader is away from the end now. */
	readonly onScroll: () => boolean;
	/** The reader opens or closes something: it stays in place. */
	readonly letGo: () => void;
	readonly toEnd: () => void;
	/** Before older rows are asked for. */
	readonly beforeOlder: () => void;
};

const left = (element: HTMLElement) => element.scrollHeight - element.scrollTop - element.clientHeight;

/** Keeps the end or the reader's place. `oldest` is the key of the first row shown. */
export function useKeepEnd(oldest: string | undefined): KeptEnd {
	const scroller = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const dock = useRef<HTMLDivElement>(null);
	const following = useRef(true);
	/** The first row before older ones come, and where it stood: for a browser that keeps no row. */
	const kept = useRef<{ readonly row: Element; readonly top: number } | undefined>(undefined);
	const [away, setAway] = useState(false);

	// Every change of a size: new rows, a text that grows, the notices below, the window.
	useLayoutEffect(() => {
		const element = scroller.current;
		const inner = content.current;
		const over = dock.current;
		if (element === null || inner === null || over === null) return;
		const observer = new ResizeObserver(() => {
			// Before the end is looked for: the last row stands above what floats.
			element.style.setProperty("--dock-size", `${over.offsetHeight}px`);
			if (following.current) element.scrollTop = element.scrollHeight;
			else if (left(element) <= AT_END) following.current = true;
			setAway(!following.current);
		});
		observer.observe(element);
		observer.observe(inner);
		observer.observe(over);
		return () => observer.disconnect();
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when older rows came
	useLayoutEffect(() => {
		const element = scroller.current;
		const { row, top } = kept.current ?? {};
		kept.current = undefined;
		if (ANCHORS || element === null || row === undefined || top === undefined) return;
		element.scrollTop += row.getBoundingClientRect().top - top;
	}, [oldest]);

	return {
		scroller,
		content,
		dock,
		away,
		onScroll: () => {
			const element = scroller.current;
			if (element === null) return false;
			following.current = left(element) <= AT_END;
			setAway(!following.current);
			return !following.current;
		},
		letGo: () => {
			following.current = false;
		},
		toEnd: () => {
			const element = scroller.current;
			if (element === null) return;
			following.current = true;
			element.scrollTop = element.scrollHeight;
		},
		beforeOlder: () => {
			const element = scroller.current;
			const row = content.current?.querySelector("[data-hc-row]");
			// Who follows the end stays there.
			if (following.current || element === null || row === null || row === undefined) return;
			// At the very start Chromium keeps no row.
			if (element.scrollTop === 0) element.scrollTop = 1;
			kept.current = { row, top: row.getBoundingClientRect().top };
		},
	};
}
