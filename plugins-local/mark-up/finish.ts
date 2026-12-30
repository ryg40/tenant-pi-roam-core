// Makes the picture for the agent, and the line that explains its marks.

import { canvasOf, drawPicture } from "./draw.ts";
import { labelsOf } from "./labels.ts";
import { drawShapes, shapesOf } from "./marks.ts";
import type { Source } from "./source.ts";
import { isMoved, isSeen, type State } from "./state.ts";
import { SCALE_MAX } from "./view.ts";

/** The programs of the agents make each larger picture smaller themselves, and less sharp. */
const SIDE = 2000;
/** The largest picture that a message takes. */
const BYTES = 5 * 1024 * 1024;

/**
 * The line for the agent when something was moved, copied or removed. It is no text of the page: agents read English. A
 * person draws arrows too, so it names the one that belongs to a move.
 */
export const NOTE =
	"The picture shows the wanted result, except for crosses and words. Thin frame: a part that was moved, copied, turned, mirrored or put in front of another. Dashed frame: its old place. Arrow without words to a thin frame: the way it moved. Cross: remove this. Words, with their box or arrow: a change still to make.";

/**
 * The picture with all that was done to it, and the line for the message. It has at most 2000 pixels on its long side. A
 * small one is twice as large, as on the stage, or its words would be too small to read.
 */
export function finish(source: Source, state: State): { readonly picture: File; readonly note: string } {
	const { crop, items } = state;
	const side = Math.max(crop.w, crop.h);
	const scale = side * SCALE_MAX < SIDE ? SCALE_MAX : Math.min(1, SIDE / side);
	const [w, h] = [Math.max(1, Math.round(crop.w * scale)), Math.max(1, Math.round(crop.h * scale))];
	const pen = canvasOf(w, h, { alpha: false });
	// A picture can have clear parts, and nobody means black by them.
	pen.fillStyle = "#fff";
	pen.fillRect(0, 0, w, h);
	pen.imageSmoothingQuality = "high";
	pen.scale(scale, scale);
	pen.translate(-crop.x, -crop.y);
	drawPicture(pen, source, state);
	drawShapes(pen, shapesOf(state, labelsOf(pen, state, source.detail)));
	const isExplained = items.some(
		(item) => isSeen(item, crop) && (item.kind === "cross" || (item.kind === "piece" && isMoved(item))),
	);
	return { picture: fileOf(pen.canvas), note: isExplained ? NOTE : "" };
}

/** PNG, or WebP when that is too large. */
function fileOf(canvas: HTMLCanvasElement): File {
	const png = encoded(canvas, "image/png");
	return png.size <= BYTES ? png : encoded(canvas, "image/webp");
}

/** Not `toBlob`: after a press of a key, Chromium lets it wait for about a second. */
function encoded(canvas: HTMLCanvasElement, type: "image/png" | "image/webp"): File {
	const text = atob(canvas.toDataURL(type, 0.9).split(",")[1]!);
	const bytes = new Uint8Array(text.length);
	for (let at = 0; at < bytes.length; at++) bytes[at] = text.charCodeAt(at);
	return new File([bytes], `marked.${type.slice("image/".length)}`, { type });
}
