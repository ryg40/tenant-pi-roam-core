// The view beside another one, by Herdr's rule (`nearest` in its `window.rs`): the nearest edge first, then the view that
// was used last, then the longest common edge, then the order of the views. Both pages of this plugin use it.

import type { PaneDirection } from "@earendil-works/pi-roam/v1/web/layout";

/** The directions of the keys. */
export const DIRECTIONS = ["left", "down", "up", "right"] as const satisfies readonly PaneDirection[];

/** A view and its place, in parts of the whole. */
export type Box = {
	readonly address: string;
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
};

/** Below it, two edges are at the same place: about one pixel of a page. */
const NOISE = 1e-3;

/** The view in `direction` from the view `from`; none at the edge. `recent`: the terminals used last, the newest first. */
export function neighbourIn(
	boxes: readonly Box[],
	from: string,
	direction: PaneDirection,
	recent: readonly string[],
): string | undefined {
	const start = boxes.find(({ address }) => address === from);
	if (start === undefined) return undefined;
	const near = boxes.flatMap((box) => {
		const { gap, common } = facing(start, box, direction);
		if (box === start || gap < -NOISE || common < NOISE) return [];
		const at = recent.indexOf(box.address);
		return [{ address: box.address, gap, common, used: at < 0 ? recent.length : at }];
	});
	const order = (a: number, b: number) => (Math.abs(a - b) < NOISE ? 0 : a - b);
	near.sort((a, b) => order(a.gap, b.gap) || a.used - b.used || order(b.common, a.common));
	return near[0]?.address;
}

/** How far `to` is from the edge of `from` in `direction`, and how much of that edge the two share. */
function facing(from: Box, to: Box, direction: PaneDirection): { readonly gap: number; readonly common: number } {
	const [right, bottom] = [from.x + from.width, from.y + from.height];
	const [toRight, toBottom] = [to.x + to.width, to.y + to.height];
	const beside = Math.min(bottom, toBottom) - Math.max(from.y, to.y);
	const above = Math.min(right, toRight) - Math.max(from.x, to.x);
	switch (direction) {
		case "left":
			return { gap: from.x - toRight, common: beside };
		case "right":
			return { gap: to.x - right, common: beside };
		case "up":
			return { gap: from.y - toBottom, common: above };
		case "down":
			return { gap: to.y - bottom, common: above };
	}
}
