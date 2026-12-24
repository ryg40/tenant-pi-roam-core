// The width of the panel beside the terminals, as the person sets it with the divider (after
// `apps/roam/plugins/coding/rail-width.ts`). Each width of the panel gives the terminals another size, which their programs
// and other windows see: a drag moves only the divider, and the panel gets the width at its end.

import { type PageSlot, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type PointerEvent, type RefObject, useLayoutEffect, useRef, useState } from "react";

/** What the terminals and the panel each keep while there is room for both, in rem. The stylesheet has the same rule. */
const LEAST_REM = 20;

/** How far an arrow key moves the divider (px). */
const KEY_STEP = 16;

type Share = { readonly now: number; readonly least: number; readonly most: number };

/** The panel's width, and the handlers of its divider. */
export type PanelWidth = {
	/** What the person set (px); `undefined`: the first width, of the stylesheet. */
	readonly width: number | undefined;
	/** The part of the row that the panel has now, and the least and the most that it can have, for the divider (%). */
	readonly share: Share;
	/** How far a drag moved the divider until now (px); `undefined`: no drag. */
	readonly moved: number | undefined;
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};

/** The width of `panel`, which stands at the end of its row, kept in `slot`, and how its divider changes it. */
export function usePanelWidth(panel: RefObject<HTMLElement | null>, slot: PageSlot<number | null>): PanelWidth {
	const [kept, keep] = usePageSlot(slot);
	const [moved, setMoved] = useState<number>();
	const [share, setShare] = useState<Share>({ now: 50, least: 0, most: 100 });
	/** The pointer that drags: a second finger on the divider does nothing. */
	const dragging = useRef<number>(undefined);
	useLayoutEffect(() => {
		const element = panel.current!;
		const row = element.parentElement!;
		const widths = new Map<Element, number>();
		const observer = new ResizeObserver((entries) => {
			for (const { target, contentRect } of entries) widths.set(target, contentRect.width);
			const inRow = widths.get(row);
			const inPanel = widths.get(element);
			// It has no width while it is hidden.
			if (!inRow || !inPanel) return;
			const percent = (width: number) => Math.min(100, Math.round((100 * width) / inRow));
			const next = {
				now: percent(inPanel),
				least: percent(least()),
				most: percent(Math.max(least(), inRow - least())),
			};
			setShare((last) =>
				last.now === next.now && last.least === next.least && last.most === next.most ? last : next,
			);
		});
		observer.observe(row);
		observer.observe(element);
		return () => observer.disconnect();
	}, [panel]);
	return {
		width: kept ?? undefined,
		share,
		moved,
		onPointerDown: (event) => {
			const element = panel.current;
			if (event.button !== 0 || element === null) return;
			event.preventDefault();
			if (dragging.current !== undefined) return;
			const { currentTarget: handle, pointerId } = event;
			dragging.current = pointerId;
			handle.setPointerCapture(pointerId);
			const from = event.clientX;
			const start = widthOf(element);
			let width = start;
			const move = ({ clientX, pointerId: id }: globalThis.PointerEvent) => {
				if (id !== pointerId) return;
				width = fitting(element, start - (clientX - from));
				setMoved(start - width);
			};
			const set = ({ pointerId: id }: globalThis.PointerEvent) => {
				if (id === pointerId && width !== start) keep(width);
			};
			// The capture ends after each end of a drag, also after one that the browser took away: that one sets nothing.
			const end = ({ pointerId: id }: globalThis.PointerEvent) => {
				if (id !== pointerId) return;
				dragging.current = undefined;
				handle.removeEventListener("pointermove", move);
				handle.removeEventListener("pointerup", set);
				handle.removeEventListener("lostpointercapture", end);
				setMoved(undefined);
			};
			handle.addEventListener("pointermove", move);
			handle.addEventListener("pointerup", set);
			handle.addEventListener("lostpointercapture", end);
		},
		onKeyDown: (event) => {
			const step = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[event.key];
			const element = panel.current;
			// With a modifier it is a key of the window.
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (step === undefined || element === null) return;
			event.preventDefault();
			keep(fitting(element, widthOf(element) + step));
		},
	};
}

function widthOf(element: Element): number {
	return element.getBoundingClientRect().width;
}

/** The nearest width to `width` that leaves both sides their least one; without the room for both, the panel has its own. */
function fitting(panel: HTMLElement, width: number): number {
	return Math.round(Math.max(least(), Math.min(width, widthOf(panel.parentElement!) - least())));
}

/** `LEAST_REM` in px. */
function least(): number {
	return LEAST_REM * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
}
