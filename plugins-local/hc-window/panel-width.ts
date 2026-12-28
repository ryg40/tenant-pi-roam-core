// The width of a part at the side of the window, as the person sets it with the divider beside it: a rail, or the page
// beside the terminals (after `apps/roam/plugins/coding/rail-width.ts`). Each width gives the terminals another size,
// which their programs and other windows see: a drag moves only the divider, and the part gets the width at its end.

import { type PageSlot, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import {
	type KeyboardEvent,
	type PointerEvent,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

/** The least, the first and the most width of the left rail in rem. `desk.module.css` has them too. */
export const RAIL = { least: 12, first: 18, most: 30 } as const;

/** The same of the right rail. `right-rail.module.css` has them too. */
export const RIGHT_RAIL = { least: 12, first: 16.25, most: 30 } as const;

/** What the terminals and the page beside them each keep while there is room for both, in rem. The stylesheets too. */
export const CONTENT_REM = 20;

/** How far an arrow key moves the divider (px). */
const KEY_STEP = 16;

/** Where a part stands, and how wide it can be. */
export type PanelPlace = {
	/** The side of its row that the part is at. */
	readonly at: "start" | "end";
	/** What gets narrower when the part gets wider. */
	readonly giver: RefObject<HTMLElement | null>;
	/** What the giver keeps, in rem. */
	readonly keeps: number;
	/** The least width of the part, in rem. */
	readonly least: number;
	/** The most width of the part, in rem; `Infinity`: all that the giver does not keep. */
	readonly most: number;
	/** The part at the other side of the giver, while it stands there: a drag of this one leaves it as wide as it is. */
	readonly other?: RefObject<HTMLElement | null> | undefined;
};

type Share = { readonly now: number; readonly least: number; readonly most: number };

/** The width of a part, and the handlers of its divider. */
export type PanelWidth = {
	/** What the person set (px); `undefined`: the first width, of the stylesheet. */
	readonly width: number | undefined;
	/** The part of the row that it has now, and the least and the most that it can have, for the divider (%). */
	readonly share: Share;
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	/** Puts the first width back. */
	readonly onDoubleClick: () => void;
};

/** The width of `panel`, kept in `slot`, and how its divider changes it. */
export function usePanelWidth(
	panel: RefObject<HTMLElement | null>,
	slot: PageSlot<number | null>,
	{ at, giver, keeps, least, most, other }: PanelPlace,
): PanelWidth {
	const [kept, keep] = usePageSlot(slot);
	const rem = useRem();
	const [share, setShare] = useState<Share>({ now: 50, least: 0, most: 100 });
	/** The pointer that drags: a second finger on the divider does nothing. */
	const dragging = useRef<number>(undefined);
	/** Ends an in-progress drag on unmount so no listener or inline offset remains. */
	const stopDrag = useRef<(() => void) | undefined>(undefined);
	useEffect(() => () => stopDrag.current?.(), []);
	// The giver can stand after the part, so its element is there only when all of the window is.
	useEffect(() => {
		const element = panel.current!;
		const gives = giver.current!;
		const observer = new ResizeObserver(() => {
			const now = widthOf(element);
			// It has no width while it is hidden.
			if (now === 0) return;
			const inRow = widthOf(element.parentElement!);
			const percent = (width: number) => Math.min(100, Math.round((100 * width) / inRow));
			const next = {
				now: percent(now),
				least: percent(least * rem),
				most: percent(mostOf(element, gives, keeps * rem, most * rem)),
			};
			setShare((last) =>
				last.now === next.now && last.least === next.least && last.most === next.most ? last : next,
			);
		});
		observer.observe(gives);
		observer.observe(element);
		return () => observer.disconnect();
	}, [panel, giver, keeps, least, most, rem]);
	// A part that `put` holds back gets the room again with the next change of it, in the same layout as that change.
	// biome-ignore lint/correctness/useExhaustiveDependencies: another `keeps` or `rem` is such a change.
	useLayoutEffect(() => {
		const free = () => {
			for (const one of [panel, other]) one?.current?.style.removeProperty("max-inline-size");
		};
		window.addEventListener("resize", free);
		return () => {
			window.removeEventListener("resize", free);
			free();
		};
	}, [panel, other, keeps, rem]);
	/** Keeps `width`. A part at the other side that gave way would take the room that this one leaves: it is held back. */
	const put = (width: number | null) => {
		const held = other?.current;
		if (held) held.style.maxInlineSize = `${widthOf(held)}px`;
		panel.current?.style.removeProperty("max-inline-size");
		keep(width);
	};
	/** The nearest width to `width` that the part can have, in whole px that are within its limits. */
	const fitting = (element: HTMLElement, width: number) =>
		clampWidth(width, Math.ceil(least * rem), Math.floor(mostOf(element, giver.current!, keeps * rem, most * rem)));
	/** What a way to the right adds to the width. */
	const sign = at === "start" ? 1 : -1;
	return {
		width: kept ?? undefined,
		share,
		onPointerDown: (event) => {
			const element = panel.current;
			if (event.button !== 0 || element === null) return;
			event.preventDefault();
			if (dragging.current !== undefined) return;
			const { currentTarget: handle, pointerId } = event;
			// It also keeps the pointer over a frame, which has a page of its own.
			handle.setPointerCapture(pointerId);
			dragging.current = pointerId;
			const from = event.clientX;
			const start = widthOf(element);
			// Compute limits once at drag start so pointermove reads no layout and triggers no React renders.
			const min = Math.ceil(least * rem);
			const max = Math.floor(Math.min(most * rem, start + Math.max(0, widthOf(giver.current!) - keeps * rem)));
			let width = start;
			const move = ({ clientX, pointerId: id }: globalThis.PointerEvent) => {
				if (id !== pointerId) return;
				width = clientX === from ? start : clampWidth(start + sign * (clientX - from), min, max);
				handle.style.transform = `translateX(${sign * (width - start)}px)`;
				if (!handle.hasAttribute("data-moved")) handle.setAttribute("data-moved", "");
			};
			const finish = () => {
				dragging.current = undefined;
				stopDrag.current = undefined;
				handle.removeEventListener("pointermove", move);
				handle.removeEventListener("pointerup", set);
				handle.removeEventListener("pointercancel", cancel);
				handle.removeEventListener("lostpointercapture", cancel);
				handle.style.removeProperty("transform");
				handle.removeAttribute("data-moved");
			};
			const set = ({ pointerId: id }: globalThis.PointerEvent) => {
				if (id !== pointerId) return;
				finish();
				if (isOther(width, start)) put(width);
			};
			// A drag that is cancelled or loses pointer capture sets nothing and clears the handle.
			const cancel = ({ pointerId: id }: globalThis.PointerEvent) => {
				if (id !== pointerId) return;
				finish();
			};
			stopDrag.current = finish;
			handle.addEventListener("pointermove", move);
			handle.addEventListener("pointerup", set);
			handle.addEventListener("pointercancel", cancel);
			handle.addEventListener("lostpointercapture", cancel);
		},
		onKeyDown: (event) => {
			const step = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[event.key];
			const element = panel.current;
			// With a modifier it is a key of the window.
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (step === undefined || element === null) return;
			event.preventDefault();
			const now = widthOf(element);
			const next = fitting(element, now + sign * step);
			if (isOther(next, now)) put(next);
		},
		onDoubleClick: () => put(null),
	};
}

/** What a rail takes at least in a window without the room, in rem: the width that is set, but not more than the first. */
export function useRailRem(slot: PageSlot<number | null>, { least, first }: typeof RAIL | typeof RIGHT_RAIL): number {
	const [kept] = usePageSlot(slot);
	const rem = useRem();
	return kept === null ? first : Math.max(least, Math.min(kept / rem, first));
}

/** One rem in px. The text size of Pi Roam sets it on the root element, and a media query does not know it. */
export function useRem(): number {
	return useSyncExternalStore(onRootStyle, remNow);
}

function onRootStyle(changed: () => void): () => void {
	const observer = new MutationObserver(changed);
	observer.observe(document.documentElement, { attributeFilter: ["style"] });
	return () => observer.disconnect();
}

function remNow(): number {
	return Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
}

/**
 * Whether `next`, in whole px, is another width than `now`, which can have a part of a px. At a limit it is not, and the
 * kept width stays: it can be one that a wider window has the room for.
 */
function isOther(next: number, now: number): boolean {
	return Math.abs(next - now) >= 1;
}

/** `width` rounded to whole px within `[min, max]`; `min` wins when `max < min`. */
function clampWidth(width: number, min: number, max: number): number {
	return Math.max(min, Math.min(Math.round(width), max));
}

/** The most width that `panel` can have now, all in px: never less than it has, also in a window without the room. */
function mostOf(panel: HTMLElement, giver: HTMLElement, keeps: number, most: number): number {
	return Math.min(most, widthOf(panel) + Math.max(0, widthOf(giver) - keeps));
}

function widthOf(element: Element): number {
	return element.getBoundingClientRect().width;
}
