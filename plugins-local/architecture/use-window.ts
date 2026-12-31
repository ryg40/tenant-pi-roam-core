// Which part of a scrolled box shows, so that only this part is drawn.

import { type RefObject, useLayoutEffect, useState } from "react";

/** How far beyond the edge lines are drawn already, in pixels. */
const BEYOND = 400;

/** How far the box scrolls until it is drawn again, in pixels. */
const STEP = 200;

/** The part of the content of `box` to draw, from its top. */
export function useWindow(box: RefObject<HTMLElement | null>): { readonly from: number; readonly to: number } {
	const [part, setPart] = useState({ from: 0, to: 1_500 });
	useLayoutEffect(() => {
		const element = box.current;
		if (element === null) return;
		const look = () => {
			const from = Math.max(0, Math.floor((element.scrollTop - BEYOND) / STEP) * STEP);
			const to = Math.ceil((element.scrollTop + element.clientHeight + BEYOND) / STEP) * STEP;
			setPart((before) => (before.from === from && before.to === to ? before : { from, to }));
		};
		look();
		element.addEventListener("scroll", look, { passive: true });
		const sizes = new ResizeObserver(look);
		sizes.observe(element);
		return () => {
			element.removeEventListener("scroll", look);
			sizes.disconnect();
		};
	}, [box]);
	return part;
}
