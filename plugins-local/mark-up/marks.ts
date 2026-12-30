// What the marks look like. One description serves the screen, as SVG, and the finished picture, on its canvas, so the agent
// sees what the person saw. On the screen a canvas would be slower: without a graphics card, the browser mixes all of it
// with the picture in each frame of a drag, also where it is empty.

import type { Label } from "./labels.ts";
import {
	type Item,
	isMoved,
	isSeen,
	middleOf,
	type Piece,
	type Point,
	piecesOf,
	type Rect,
	type State,
	standOf,
} from "./state.ts";

/** One colour for all marks. Its white edge shows it on each background. */
const MARK = "#b3124f";
const EDGE = "#fff";

const LINE = 2.2;
/** The line around a place and through a cross. */
const THIN = 1.6;
/** On a small thing a cross is thinner, or its words could not be read below it. */
const CROSS_MIN = 0.7;
/** The height, in units, from which a cross has its full line. */
const CROSS_FULL = 60;

/** A line with its white edge, or words on their plate. All sizes are in pixels of the picture. */
export type Shape =
	| {
			readonly kind: "line";
			/** Its way, as SVG writes it. */
			readonly path: string;
			readonly width: number;
			readonly edge: number;
			readonly dash: readonly number[];
	  }
	| { readonly kind: "label"; readonly label: Label; readonly unit: number };

/** The measure for lines and words: about 2 pixels of the picture that the agent gets. */
export function unitOf({ w, h }: Rect): number {
	return Math.max(w, h, 600) / 1000;
}

/** All marks of `state`, the lowest first. `lifted`: the piece under the pointer, whose place is not settled. */
export function shapesOf(state: State, labels: readonly Label[], lifted?: number): readonly Shape[] {
	const unit = unitOf(state.crop);
	const pieces = piecesOf(state.items).filter(({ id }) => id !== lifted);
	return [
		...state.items.filter((item) => isSeen(item, state.crop)).flatMap((item) => linesOf(unit, item, pieces)),
		...labels.map((label): Shape => ({ kind: "label", label, unit })),
	];
}

/** The lines of `item`. `pieces`: the ones that lie at their places, the lowest first. */
function linesOf(unit: number, item: Item, pieces: readonly Piece[]): readonly Shape[] {
	switch (item.kind) {
		case "piece":
			return moveOf(unit, item, pieces);
		case "cross":
			return crossOf(unit, item.rect);
		case "box":
			return [line(unit, frameOf(item.rect), LINE)];
		case "arrow":
			return arrowOf(unit, item.a, item.b);
		case "text":
			return [];
	}
}

/** Draws `shapes` on a canvas. */
export function drawShapes(pen: CanvasRenderingContext2D, shapes: readonly Shape[]): void {
	pen.lineCap = "round";
	pen.lineJoin = "round";
	for (const shape of shapes) {
		if (shape.kind === "line") {
			const path = new Path2D(shape.path);
			pen.setLineDash([]);
			pen.strokeStyle = EDGE;
			pen.lineWidth = shape.edge;
			pen.stroke(path);
			pen.setLineDash([...shape.dash]);
			pen.strokeStyle = MARK;
			pen.lineWidth = shape.width;
			pen.stroke(path);
			continue;
		}
		for (const { x, y, w, h, radius, fill } of platesOf(shape.label, shape.unit)) {
			pen.fillStyle = fill;
			pen.beginPath();
			pen.roundRect(x, y, w, h, radius);
			pen.fill();
		}
		pen.fillStyle = EDGE;
		pen.font = shape.label.font;
		for (const { text, x, y } of wordsOf(shape.label, shape.unit)) pen.fillText(text, x, y);
	}
}

/** `shapes` as elements of an SVG. */
export function elementsOf(shapes: readonly Shape[]): readonly SVGElement[] {
	return shapes.flatMap((shape) => {
		if (shape.kind === "line") {
			const { path: d, width, edge, dash } = shape;
			const both = { d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
			return [
				element("path", { ...both, stroke: EDGE, "stroke-width": edge }),
				element("path", { ...both, stroke: MARK, "stroke-width": width, "stroke-dasharray": dash.join(" ") }),
			];
		}
		const { label, unit } = shape;
		return [
			...platesOf(label, unit).map(({ x, y, w, h, radius, fill }) =>
				element("rect", { x, y, width: w, height: h, rx: radius, fill }),
			),
			...wordsOf(label, unit).map(({ text, x, y }) => {
				const words = element("text", { x, y, fill: EDGE });
				words.style.font = label.font;
				words.textContent = text;
				return words;
			}),
		];
	});
}

function element(name: "path" | "rect" | "text", values: Readonly<Record<string, string | number>>): SVGElement {
	const made = document.createElementNS("http://www.w3.org/2000/svg", name);
	for (const [key, value] of Object.entries(values)) made.setAttribute(key, String(value));
	return made;
}

/** The plate of a label with its white edge below it. */
function platesOf({ x, y, w, h }: Label, unit: number) {
	return [
		{ x: x - unit, y: y - unit, w: w + 2 * unit, h: h + 2 * unit, radius: 5 * unit, fill: EDGE },
		{ x, y, w, h, radius: 4 * unit, fill: MARK },
	];
}

/** The lines of a label, each from its left end on the line that letters stand on. */
function wordsOf({ x, y, h, lines, lineHeight }: Label, unit: number) {
	const top = y + (h - lines.length * lineHeight) / 2;
	return lines.map((text, at) => ({ text, x: x + 5 * unit, y: top + at * lineHeight + 0.78 * lineHeight }));
}

/**
 * What was done with a piece: a dashed frame at the old place, a frame at the new one, and an arrow between them. A piece
 * hides the frames below it, so that its words stay clear and the agent sees which one is in front.
 */
function moveOf(unit: number, piece: Piece, pieces: readonly Piece[]): readonly Shape[] {
	const { from } = piece;
	const at = pieces.indexOf(piece);
	const isLifted = at === -1;
	if (!isMoved(piece) && !isLifted) return [];
	const old = piece.isCut ? [line(unit, openFrame(from, pieces.map(standOf)), THIN, [5, 5])] : [];
	if (isLifted) return old;
	const to = standOf(piece);
	const both = [...old, line(unit, openFrame(to, pieces.slice(at + 1).map(standOf)), 1.2)];
	if (piece.x === from.x && piece.y === from.y) return both;
	const [a, b] = [middleOf(from), middleOf(to)];
	const [dx, dy] = [b.x - a.x, b.y - a.y];
	// The share of the way that lies inside each of the two.
	const share = ({ w, h }: Rect) => Math.min(w / 2 / Math.abs(dx || 1e-9), h / 2 / Math.abs(dy || 1e-9));
	const [start, end] = [share(from), share(to)];
	if (start + end > 0.94) return [...both, ...arrowOf(unit, a, b)];
	return [
		...both,
		...arrowOf(unit, { x: a.x + dx * start, y: a.y + dy * start }, { x: b.x - dx * end, y: b.y - dy * end }),
	];
}

function crossOf(unit: number, rect: Rect): readonly Shape[] {
	const { x, y, w, h } = rect;
	const width = Math.max(CROSS_MIN, Math.min(THIN, (THIN * Math.min(w, h)) / unit / CROSS_FULL));
	const path = `M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}`;
	return [line(unit, frameOf(rect), THIN), line(unit, path, width)];
}

function arrowOf(unit: number, a: Point, b: Point): readonly Shape[] {
	const angle = Math.atan2(b.y - a.y, b.x - a.x);
	const size = 11 * unit;
	const side = (by: number) => `M${b.x} ${b.y}l${Math.cos(angle + by) * size} ${Math.sin(angle + by) * size}`;
	return [line(unit, `M${a.x} ${a.y}L${b.x} ${b.y}`, LINE), line(unit, side(2.6) + side(-2.6), LINE)];
}

/** A line of `width` units. */
function line(unit: number, path: string, width: number, dash: readonly number[] = []): Shape {
	const edge = (width + Math.min(1.8, width * 1.2)) * unit;
	return { kind: "line", path, width: width * unit, edge, dash: dash.map((part) => part * unit) };
}

function frameOf({ x, y, w, h }: Rect): string {
	return `M${x} ${y}h${w}v${h}h${-w}z`;
}

/** The frame of `rect` without what lies below one of `covers`. */
function openFrame(rect: Rect, covers: readonly Rect[]): string {
	const { x, y, w, h } = rect;
	/** The open parts of a side from `a` to `b`, below the covers that `reach` gives the two ends of. */
	const open = (a: number, b: number, reach: (cover: Rect) => readonly [number, number] | undefined) =>
		covers.reduce<readonly (readonly [number, number])[]>(
			(parts, cover) => {
				const [from, to] = reach(cover) ?? [b, b];
				return parts
					.flatMap(([start, end]) => [[start, Math.min(end, from)] as const, [Math.max(start, to), end] as const])
					.filter(([start, end]) => end > start);
			},
			[[a, b]],
		);
	const across = (at: number) =>
		open(x, x + w, (cover) => (at > cover.y && at < cover.y + cover.h ? [cover.x, cover.x + cover.w] : undefined))
			.map(([start, end]) => `M${start} ${at}H${end}`)
			.join("");
	const down = (at: number) =>
		open(y, y + h, (cover) => (at > cover.x && at < cover.x + cover.w ? [cover.y, cover.y + cover.h] : undefined))
			.map(([start, end]) => `M${at} ${start}V${end}`)
			.join("");
	return across(y) + across(y + h) + down(x) + down(x + w);
}
