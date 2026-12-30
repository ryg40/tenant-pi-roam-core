// Where the words of the marks stand. A label takes the place at its mark where it hides the least of the page.

import { unitOf } from "./marks.ts";
import type { Detail } from "./source.ts";
import type { Item, Point, Rect, State } from "./state.ts";
import { isSeen, standOf } from "./state.ts";

export type Label = Rect & {
	/** The mark that it belongs to. */
	readonly id: number;
	readonly lines: readonly string[];
	readonly lineHeight: number;
	readonly font: string;
};

/** The share of a plain page that counts as detail below a piece: what a piece shows is not looked at. */
const PIECE_DETAIL = 0.2;

/** Two places that differ by less than this share of a label count as the same, and the first one is taken. */
const STEP = 0.004;

/** The labels of all marks with words on the part `crop`, each clear of the ones before it. */
export function labelsOf(pen: CanvasRenderingContext2D, state: State, detail: Detail | undefined): readonly Label[] {
	const unit = unitOf(state.crop);
	const font = `600 ${13 * unit}px "Nunito Sans", "DejaVu Sans", sans-serif`;
	const lineHeight = 16 * unit;
	pen.font = font;
	const labels: Label[] = [];
	for (const item of state.items) {
		if (item.kind === "piece" || item.kind === "cross" || item.words === "") continue;
		if (!isSeen(item, state.crop)) continue;
		const lines = linesOf(pen, item.words, Math.max(state.crop.w * 0.4, 160 * unit));
		const w = Math.max(...lines.map((line) => pen.measureText(line).width)) + 10 * unit;
		const h = lines.length * lineHeight + 4 * unit;
		const spots = spotsOf(item, w, h, 3 * unit).map(({ x, y }) => ({ x, y, w, h }));
		// Only its label tells how far a text goes.
		if (item.kind === "text" && overlap(spots[0]!, state.crop) === 0) continue;
		const spot = bestOf(spots, state, labels, detail);
		labels.push({ ...spot, id: item.id, lines, lineHeight, font });
	}
	return labels;
}

/** The places for a label of `w` times `h` at `item`, the best one first when all hide the same. */
function spotsOf(item: Exclude<Item, { kind: "piece" | "cross" }>, w: number, h: number, gap: number): Point[] {
	switch (item.kind) {
		case "text":
			return [{ x: item.at.x, y: item.at.y - h / 2 }];
		case "box": {
			const { rect } = item;
			const [left, right] = [rect.x, rect.x + rect.w - w];
			const [above, below] = [rect.y - h - gap, rect.y + rect.h + gap];
			const [top, bottom] = [rect.y + gap, rect.y + rect.h - h - gap];
			return [
				{ x: left, y: above },
				{ x: right, y: above },
				{ x: left, y: below },
				{ x: right, y: below },
				{ x: rect.x + rect.w + gap, y: rect.y },
				{ x: rect.x - w - gap, y: rect.y },
				{ x: left + gap, y: top },
				{ x: right - gap, y: top },
				{ x: left + gap, y: bottom },
				{ x: right - gap, y: bottom },
			];
		}
		case "arrow": {
			const { a, b } = item;
			const [dx, dy] = [b.x - a.x, b.y - a.y];
			const beside = (isLeft: boolean) => ({ x: isLeft ? a.x - w - gap : a.x + gap, y: a.y - h / 2 });
			const over = (isAbove: boolean) => ({ x: a.x - w / 2, y: isAbove ? a.y - h - gap : a.y + gap });
			// Behind the start first: there it covers no part of the arrow.
			return Math.abs(dx) > Math.abs(dy)
				? [beside(dx > 0), over(dy >= 0), over(dy < 0)]
				: [over(dy > 0), beside(dx >= 0), beside(dx < 0)];
		}
	}
}

/** The one of `spots` that hides the least, and stands on the picture and on no other label. */
function bestOf(spots: readonly Rect[], state: State, labels: readonly Label[], detail: Detail | undefined): Rect {
	const { crop } = state;
	const isWhole = (spot: Rect) => overlap(spot, crop) >= spot.w * spot.h * 0.999;
	const isFree = (spot: Rect) => labels.every((label) => overlap(spot, label) === 0);
	const cost = (spot: Rect) => {
		const pieces = state.items.filter((item) => item.kind === "piece");
		const covered = pieces.reduce((sum, piece) => sum + overlap(spot, standOf(piece)), 0);
		return Math.round(((detail?.(spot) ?? 0) + (covered / (spot.w * spot.h)) * PIECE_DETAIL) / STEP);
	};
	// No place on the picture is whole, as for a box around all of it: the first ones are pushed in.
	const placed = [...spots.filter(isWhole), ...spots.map((spot) => pushedIn(spot, crop))];
	const free = placed.filter(isFree);
	const open = spots.filter((spot) => isWhole(spot) && isFree(spot));
	const from = open.length > 0 ? open : free.length > 0 ? free : placed;
	return from.map((spot) => ({ spot, cost: cost(spot) })).reduce((best, one) => (one.cost < best.cost ? one : best))
		.spot;
}

/** `text` in lines of at most `width`. A word that is longer has a line of its own. */
function linesOf(pen: CanvasRenderingContext2D, text: string, width: number): readonly string[] {
	const lines: string[] = [];
	for (const word of text.split(/\s+/)) {
		const last = lines.at(-1);
		if (last !== undefined && pen.measureText(`${last} ${word}`).width <= width)
			lines[lines.length - 1] = `${last} ${word}`;
		else lines.push(word);
	}
	return lines;
}

function pushedIn(spot: Rect, crop: Rect): Rect {
	return {
		...spot,
		x: Math.max(crop.x, Math.min(spot.x, crop.x + crop.w - spot.w)),
		y: Math.max(crop.y, Math.min(spot.y, crop.y + crop.h - spot.h)),
	};
}

/** The size of the area that two rectangles share. */
function overlap(a: Rect, b: Rect): number {
	const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
	const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
	return Math.max(0, w) * Math.max(0, h);
}
