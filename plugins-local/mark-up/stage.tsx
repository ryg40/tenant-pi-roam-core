// The picture with all that stands on it, and what the mouse, a pen or a finger does there. The picture, each hole and each
// piece is a layer of its own: a drag changes only the place of two layers, and nothing is drawn again. Each has its size in
// pixels of the screen: below an element with a scale, a browser draws the whole picture again for each frame.

import { type PointerEvent, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { canvasOf, holesOf, matrixOf } from "./draw.ts";
import { isMod, type Tool } from "./keys.ts";
import { type Label, labelsOf } from "./labels.ts";
import type { Live } from "./live.ts";
import { elementsOf, shapesOf } from "./marks.ts";
import type { Source } from "./source.ts";
import styles from "./stage.module.css";
import {
	between,
	choose,
	chosenItem,
	contains,
	crop,
	type Editing,
	type Item,
	inside,
	type Mark,
	move,
	nextId,
	type Piece,
	type Point,
	piecesOf,
	type Rect,
	type State,
	standOf,
} from "./state.ts";
import { onStage, type View } from "./view.ts";

/** What the pointer does from its press on. */
type Gesture =
	| { readonly kind: "draw"; readonly from: Point }
	| { readonly kind: "move"; readonly from: Point; readonly item: Item };

/** A press that moves less than this, in pixels of the screen, is no drag. */
const DRAG_MIN = 4;
/** The distance between the buttons and what they are for. */
const GAP = 8;
/** How far from the line of a box or an arrow a press still means it, in pixels of the screen. */
const REACH = 8;

export function Stage({
	acts,
	children,
	editing,
	label,
	live,
	onCut,
	onMark,
	onTool,
	source,
	stage,
	tool,
	view,
	writing,
}: {
	/** The buttons for what is chosen. They stand beside it. */
	readonly acts: ReactNode;
	/** What else stands above the picture. */
	readonly children: ReactNode;
	readonly editing: Editing;
	readonly label: string;
	readonly live: Live<Editing>;
	/** Cuts or copies the chosen rectangle. */
	readonly onCut: (how: "cut" | "copy") => void;
	/** The person drew a mark, which now waits for its words. */
	readonly onMark: (mark: Mark) => void;
	readonly onTool: (tool: Tool) => void;
	readonly source: Source;
	readonly stage: RefObject<HTMLDivElement | null>;
	readonly tool: Tool;
	readonly view: View;
	/** The mark that waits for its words. */
	readonly writing: Mark | undefined;
}) {
	const { now } = editing;
	const picture = useRef<HTMLDivElement>(null);
	const marks = useRef<SVGSVGElement>(null);
	/** Measures the words of the marks. */
	const [ruler] = useState(() => canvasOf(1, 1));
	const frame = useRef<HTMLDivElement>(null);
	const row = useRef<HTMLDivElement>(null);
	const layers = useRef(new Map<number, HTMLElement>());
	const labels = useRef<readonly Label[]>([]);
	const gesture = useRef<Gesture>(undefined);
	/** Where the marks are on the screen, since the press of a drag. */
	const corner = useRef<DOMRect>(undefined);

	/** Draws the marks of `state`. `lifted`: the piece under the pointer. */
	const paint = (state: State, lifted?: number) => {
		labels.current = labelsOf(ruler, state, source.detail);
		marks.current!.replaceChildren(...elementsOf(shapesOf(state, labels.current, lifted)));
	};
	const placeFrame = (rect: Rect | undefined) => {
		const { style } = frame.current!;
		style.display = rect === undefined ? "none" : "";
		if (rect === undefined) return;
		const { x, y, w, h } = onStage(rect, now.crop, { ...view, left: 0, top: 0 });
		style.width = `${w}px`;
		style.height = `${h}px`;
		style.transform = `translate(${x}px, ${y}px)`;
	};
	/** Below what is chosen, else above it, else on its lower edge. */
	const placeActs = (rect: Rect | undefined) => {
		const { offsetHeight, offsetWidth, parentElement, style } = row.current!;
		if (rect === undefined) return;
		const room = { w: parentElement!.clientWidth, h: parentElement!.clientHeight };
		const { x, y, h } = onStage(rect, now.crop, view);
		const [below, above, lowest] = [y + h + GAP, y - offsetHeight - GAP, room.h - offsetHeight - GAP];
		style.left = `${Math.max(GAP, Math.min(x, room.w - offsetWidth - GAP))}px`;
		style.top = `${below <= lowest ? below : above >= GAP ? above : lowest}px`;
	};
	const placePiece = (piece: Piece) => {
		const [a, b, c, d, x, y] = matrixOf(piece);
		layers.current.get(piece.id)!.style.transform = `matrix(${[a, b, c, d, x * view.scale, y * view.scale].join()})`;
	};
	/** Shows `shown` as it is, without what a drag changed. */
	const settle = (shown: Editing) => {
		for (const piece of piecesOf(shown.now.items)) placePiece(piece);
		paint(writing === undefined ? shown.now : { ...shown.now, items: [...shown.now.items, writing] });
		const area = areaOfChosen(shown, labels.current);
		placeFrame(area);
		placeActs(area);
	};
	useLayoutEffect(() => {
		const { image } = source;
		image.style.width = `${image.naturalWidth * view.scale}px`;
		picture.current!.replaceChildren(image);
	}, [source, view.scale]);
	useLayoutEffect(() => settle(editing));

	const pointOf = ({ clientX, clientY }: PointerEvent): Point => {
		// Not in each move of a drag: the browser would lay out the page anew for it.
		if (gesture.current === undefined) corner.current = marks.current!.getBoundingClientRect();
		const { left, top } = corner.current!;
		return { x: (clientX - left) / view.scale + now.crop.x, y: (clientY - top) / view.scale + now.crop.y };
	};
	const itemAt = (point: Point) => itemOn(live.read().now, labels.current, point, REACH / view.scale);

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		// A second finger on the glass draws and moves nothing, here and below.
		if (!event.isPrimary) return;
		if (event.button !== 0 || (event.target as Element).closest("[data-over]") !== null) return;
		// The browser gives the focus after this event, and takes it from a field for words that opens now.
		event.preventDefault();
		event.currentTarget.focus();
		event.currentTarget.setPointerCapture(event.pointerId);
		const from = pointOf(event);
		if (tool === "text")
			return onMark({ kind: "text", id: nextId(live.read()), at: onPicture(from, now.crop), words: "" });
		const moveChosen = () => {
			const item = chosenItem(live.read());
			if (item !== undefined) gesture.current = { kind: "move", from, item };
		};
		event.currentTarget.dataset.busy = "";
		const { chosen } = live.read();
		if (tool === "select" && chosen.kind === "rect" && contains(chosen.rect, from)) {
			onCut(isMod(event) ? "copy" : "cut");
			return moveChosen();
		}
		const item = tool === "select" ? itemAt(from) : undefined;
		if (item === undefined) {
			live.set(choose(live.read(), { kind: "nothing" }));
			gesture.current = { kind: "draw", from };
			return;
		}
		live.set(choose(live.read(), { kind: "item", id: item.id }));
		if (isMod(event)) onCut("copy");
		moveChosen();
	};

	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		if (!event.isPrimary) return;
		const point = pointOf(event);
		const doing = gesture.current;
		if (doing === undefined) {
			const { chosen } = live.read();
			const isGrab =
				tool === "select" &&
				((chosen.kind === "rect" && contains(chosen.rect, point)) || itemAt(point) !== undefined);
			event.currentTarget.style.cursor = isGrab ? "move" : "";
			return;
		}
		if (doing.kind === "draw") {
			if (tool === "arrow") {
				const { crop, items } = live.read().now;
				return paint({ crop, items: [...items, { kind: "arrow", id: 0, a: doing.from, b: point, words: "" }] });
			}
			return placeFrame(between(doing.from, point));
		}
		const { x: dx, y: dy } = minus(point, doing.from);
		if (doing.item.kind === "piece") {
			const { item } = doing;
			// Once: from now on only two layers move.
			if (event.currentTarget.dataset.busy !== "moves") {
				event.currentTarget.dataset.busy = "moves";
				paint(live.read().now, item.id);
			}
			const there = { ...item, x: item.x + dx, y: item.y + dy };
			placePiece(there);
			return placeFrame(standOf(there));
		}
		const moved = move(live.read(), dx, dy);
		paint(moved.now);
		placeFrame(areaOfChosen(moved, labels.current));
	};

	const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
		if (!event.isPrimary) return;
		const doing = gesture.current;
		gesture.current = undefined;
		delete event.currentTarget.dataset.busy;
		if (doing === undefined) return;
		const before = live.read();
		const point = pointOf(event);
		const { x: dx, y: dy } = minus(point, doing.from);
		if (event.type === "pointercancel" || Math.hypot(dx, dy) * view.scale < DRAG_MIN) return settle(before);
		if (doing.kind === "move") return live.set(move(before, dx, dy));
		const id = nextId(before);
		if (tool === "arrow") {
			const [a, b] = [onPicture(doing.from, now.crop), onPicture(point, now.crop)];
			return onMark({ kind: "arrow", id, a, b, words: "" });
		}
		const rect = inside(between(doing.from, point), now.crop);
		if (rect.w < 2 || rect.h < 2) return settle(before);
		if (tool === "box") return onMark({ kind: "box", id, rect, words: "" });
		if (tool === "select") return live.set(choose(before, { kind: "rect", rect }));
		live.set(crop(before, rect));
		onTool("select");
	};

	return (
		<div
			aria-label={label}
			className={styles.stage}
			data-mark-up-stage=""
			data-tool={tool}
			onPointerCancel={onPointerUp}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			ref={stage}
			role="application"
			// biome-ignore lint/a11y/noNoninteractiveTabindex: the keys of the editor work from here
			tabIndex={0}
		>
			<div className={styles.view} style={{ left: view.left, top: view.top, width: view.w, height: view.h }}>
				<div
					className={styles.ground}
					style={{ transform: `translate(${-now.crop.x * view.scale}px, ${-now.crop.y * view.scale}px)` }}
				>
					<div ref={picture} />
					{holesOf(now).map(({ id, from, fill }) => (
						<div
							key={`hole-${id}`}
							style={{
								width: from.w * view.scale,
								height: from.h * view.scale,
								background: fill,
								transform: `translate(${from.x * view.scale}px, ${from.y * view.scale}px)`,
							}}
						/>
					))}
					{piecesOf(now.items).map(({ id, pixels }) => (
						<Layer id={id} key={id} layers={layers.current} pixels={pixels} scale={view.scale} />
					))}
				</div>
				<svg
					aria-hidden="true"
					className={styles.marks}
					height={view.h}
					ref={marks}
					viewBox={`${now.crop.x} ${now.crop.y} ${now.crop.w} ${now.crop.h}`}
					width={view.w}
				/>
				<div className={styles.frame} data-chosen={editing.chosen.kind} ref={frame} />
			</div>
			<div className={styles.acts} data-over="" ref={row}>
				{acts}
			</div>
			{children}
		</div>
	);
}

/** The layer of one piece, drawn in the size of the screen: a browser shrinks a large canvas with rough edges. */
function Layer({
	id,
	layers,
	pixels,
	scale,
}: {
	readonly id: number;
	/** Where the stage finds the layers, to give them their places. */
	readonly layers: Map<number, HTMLElement>;
	readonly pixels: HTMLCanvasElement;
	readonly scale: number;
}) {
	const layer = useRef<HTMLCanvasElement>(null);
	useLayoutEffect(() => {
		layers.set(id, layer.current!);
		return () => void layers.delete(id);
	}, [id, layers]);
	useLayoutEffect(() => {
		const canvas = layer.current!;
		const size = Math.min(1, scale * devicePixelRatio);
		canvas.width = Math.max(1, Math.round(pixels.width * size));
		canvas.height = Math.max(1, Math.round(pixels.height * size));
		const pen = canvas.getContext("2d")!;
		pen.imageSmoothingQuality = "high";
		pen.drawImage(pixels, 0, 0, canvas.width, canvas.height);
	}, [pixels, scale]);
	return (
		<canvas
			className={styles.piece}
			data-mark-up-piece=""
			ref={layer}
			style={{ width: pixels.width * scale, height: pixels.height * scale }}
		/>
	);
}

/**
 * The place in `crop` that is next to `point`: a mark beside the picture would not be seen. Inside its right and lower
 * edge, as words that start on the edge have no part on the picture (`labels.ts`).
 */
function onPicture({ x, y }: Point, crop: Rect): Point {
	return {
		x: Math.max(crop.x, Math.min(crop.x + crop.w - 1, x)),
		y: Math.max(crop.y, Math.min(crop.y + crop.h - 1, y)),
	};
}

/** The place of what is chosen. */
function areaOfChosen(editing: Editing, labels: readonly Label[]): Rect | undefined {
	if (editing.chosen.kind === "rect") return editing.chosen.rect;
	const item = chosenItem(editing);
	return item === undefined ? undefined : areaOf(item, labels);
}

function areaOf(item: Item, labels: readonly Label[]): Rect | undefined {
	switch (item.kind) {
		case "piece":
			return standOf(item);
		case "cross":
		case "box":
			return item.rect;
		case "arrow":
			return between(item.a, item.b);
		case "text":
			return labels.find(({ id }) => id === item.id);
	}
}

/** The highest item at `point`: a mark by its line or its words, so that a person can still cut inside a box. */
function itemOn({ items }: State, labels: readonly Label[], point: Point, reach: number): Item | undefined {
	const isAt = (item: Item) => {
		switch (item.kind) {
			case "piece":
				return contains(standOf(item), point);
			case "cross":
				return contains(item.rect, point);
			case "box":
				return contains(grown(item.rect, reach), point) && !contains(grown(item.rect, -reach), point);
			case "arrow":
				return distance(point, item.a, item.b) <= reach;
			case "text":
				return false;
		}
	};
	const isWords = (item: Item) => labels.some((label) => label.id === item.id && contains(label, point));
	const [pieces, marks] = [piecesOf(items), items.filter((item) => item.kind !== "piece")];
	return marks.findLast((item) => isWords(item) || isAt(item)) ?? pieces.findLast(isAt);
}

function grown({ x, y, w, h }: Rect, by: number): Rect {
	return { x: x - by, y: y - by, w: w + 2 * by, h: h + 2 * by };
}

/** How far `point` is from the line between `a` and `b`. */
function distance(point: Point, a: Point, b: Point): number {
	const [way, to] = [minus(b, a), minus(point, a)];
	const share = Math.max(0, Math.min(1, (to.x * way.x + to.y * way.y) / (way.x ** 2 + way.y ** 2)));
	return Math.hypot(to.x - way.x * share, to.y - way.y * share);
}

function minus(a: Point, b: Point): Point {
	return { x: a.x - b.x, y: a.y - b.y };
}
