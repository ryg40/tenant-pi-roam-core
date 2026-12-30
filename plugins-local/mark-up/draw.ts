// Draws the picture with its pieces and holes, and cuts new pieces out of it. What the marks look like is in `marks.ts`.

import type { Source } from "./source.ts";
import { type Piece, piecesOf, type Rect, type State, standOf } from "./state.ts";

type Pen = CanvasRenderingContext2D;

/** The holes from the oldest to the newest. They lie below all pieces. */
export function holesOf({ items }: State): readonly Piece[] {
	return piecesOf(items)
		.filter(({ isCut }) => isCut)
		.toSorted((a, b) => a.id - b.id);
}

/** Where the pixels of a piece go: the six numbers of a `matrix()`, for the screen and for a canvas. */
export function matrixOf(piece: Piece): readonly [number, number, number, number, number, number] {
	const { w, h } = piece.from;
	const stand = standOf(piece);
	const [cos, sin] = [[1, 0] as const, [0, 1] as const, [-1, 0] as const, [0, -1] as const][piece.turns]!;
	const side = piece.isMirrored ? -1 : 1;
	const [a, b, c, d] = [cos * side, sin * side, -sin, cos];
	const x = stand.x + stand.w / 2 - (a * w + c * h) / 2;
	const y = stand.y + stand.h / 2 - (b * w + d * h) / 2;
	return [a, b, c, d, x, y];
}

/** Draws the picture as it is now, without marks. */
export function drawPicture(pen: Pen, source: Source, state: State): void {
	drawGround(pen, source, state);
	for (const piece of piecesOf(state.items)) {
		pen.save();
		pen.transform(...matrixOf(piece));
		pen.drawImage(piece.pixels, 0, 0);
		pen.restore();
	}
}

/** The pixels of the picture at `rect`, and the colour for the hole there. A piece above it stays where it is. */
export function liftOut(source: Source, state: State, rect: Rect): Pick<Piece, "pixels" | "fill"> {
	const pen = canvasOf(rect.w, rect.h);
	pen.translate(-rect.x, -rect.y);
	drawGround(pen, source, state);
	return { pixels: pen.canvas, fill: colourAround(source, state, rect) };
}

/** The pixels of a piece as it stands now, for a copy of it. */
export function pixelsOf(piece: Piece): HTMLCanvasElement {
	const stand = standOf(piece);
	const pen = canvasOf(stand.w, stand.h);
	pen.translate(-stand.x, -stand.y);
	pen.transform(...matrixOf(piece));
	pen.drawImage(piece.pixels, 0, 0);
	return pen.canvas;
}

/** The context of a new canvas. */
export function canvasOf(w: number, h: number, settings?: CanvasRenderingContext2DSettings): Pen {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const pen = canvas.getContext("2d", settings);
	if (pen === null) throw new Error("mark-up: the browser has no room for another canvas");
	return pen;
}

/** The picture with its holes. */
function drawGround(pen: Pen, { image, bitmap }: Source, state: State): void {
	pen.drawImage(bitmap ?? image, 0, 0);
	for (const { from, fill } of holesOf(state)) {
		pen.fillStyle = fill;
		pen.fillRect(from.x, from.y, from.w, from.h);
	}
}

/** How many points of each side of a cut are looked at. The cost is the same for each size of a cut. */
const POINTS = 64;

/** The colour that stands most often around `rect`. */
function colourAround(source: Source, state: State, { x, y, w, h }: Rect): string {
	const counts = new Map<string, number>();
	const count = (from: Rect, columns: number, rows: number) => {
		const pen = canvasOf(columns, rows, { willReadFrequently: true });
		pen.imageSmoothingEnabled = false;
		pen.scale(columns / from.w, rows / from.h);
		pen.translate(-from.x, -from.y);
		drawGround(pen, source, state);
		const { data } = pen.getImageData(0, 0, columns, rows);
		for (let at = 0; at < data.length; at += 4) {
			if (data[at + 3] !== 255) continue;
			const colour = `rgb(${data[at]} ${data[at + 1]} ${data[at + 2]})`;
			counts.set(colour, (counts.get(colour) ?? 0) + 1);
		}
	};
	// One pixel of distance: the edge of a thing is often soft.
	if (y >= 2) count({ x, y: y - 2, w, h: 1 }, POINTS, 1);
	if (y + h + 2 <= source.h) count({ x, y: y + h + 1, w, h: 1 }, POINTS, 1);
	if (x >= 2) count({ x: x - 2, y, w: 1, h }, 1, POINTS);
	if (x + w + 2 <= source.w) count({ x: x + w + 1, y, w: 1, h }, 1, POINTS);
	return [...counts].reduce((most, one) => (one[1] > most[1] ? one : most), ["rgb(255 255 255)", 0] as const)[0];
}
