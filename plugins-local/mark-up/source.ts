// The pasted picture as the editor reads it. The person sees it first; what a cut and a label need comes after that.

import { useEffect, useState } from "react";
import { canvasOf } from "./draw.ts";
import type { Rect } from "./state.ts";

/** How much there is to see at a place of the picture: the share of its points that differ from the next one, 0 to 1. */
export type Detail = (rect: Rect) => number;

export type Source = {
	readonly image: HTMLImageElement;
	readonly w: number;
	readonly h: number;
	/** The same picture, ready to be drawn: a cut from it takes a quarter of the time. */
	readonly bitmap?: ImageBitmap;
	readonly detail?: Detail;
};

/** The picture in a file as the browser shows it: `undefined` until it can, `"unread"` when it cannot. */
export type Shown = HTMLImageElement | "unread" | undefined;

/** Gets the picture in `file` ready to be shown. The button does this at once, so that the editor opens with it. */
export function useShown(file: File): Shown {
	const [shown, setShown] = useState<Shown>();
	useEffect(() => {
		let isGone = false;
		const image = new Image();
		image.alt = "";
		image.src = URL.createObjectURL(file);
		image.decode().then(
			() => !isGone && setShown(image),
			() => !isGone && setShown("unread"),
		);
		return () => {
			isGone = true;
			setShown(undefined);
			URL.revokeObjectURL(image.src);
		};
	}, [file]);
	return shown;
}

/** `image`, the picture in `file`, as the editor reads it. */
export function useSource(image: HTMLImageElement, file: File): Source {
	const [ready, setReady] = useState<Pick<Source, "bitmap" | "detail">>();
	useEffect(() => {
		let isGone = false;
		let bitmap: ImageBitmap | undefined;
		const read = async () => {
			await nextFrame();
			bitmap = await createImageBitmap(file);
			if (isGone) bitmap.close();
			else setReady({ bitmap, detail: detailOf(bitmap) });
		};
		// Without the two, a cut takes longer and a label takes the first place at its mark.
		read().catch(() => {});
		return () => {
			isGone = true;
			bitmap?.close();
		};
	}, [file]);
	return { image, w: image.naturalWidth, h: image.naturalHeight, ...ready };
}

/** The width of the small copy that the detail is counted on. */
const COPY = 1000;
/** The smallest difference of two points that counts, of 255: words do, the fine line around a card does not. */
const SEEN = 48;

function detailOf(bitmap: ImageBitmap): Detail {
	const scale = Math.min(1, COPY / Math.max(bitmap.width, bitmap.height));
	const w = Math.max(1, Math.round(bitmap.width * scale));
	const h = Math.max(1, Math.round(bitmap.height * scale));
	const pen = canvasOf(w, h, { willReadFrequently: true });
	pen.drawImage(bitmap, 0, 0, w, h);
	const { data } = pen.getImageData(0, 0, w, h);
	const light = (at: number) => data[at]! * 0.3 + data[at + 1]! * 0.6 + data[at + 2]! * 0.1;
	// Each entry has the number of edges to the left of and above its point, so that any place takes four reads.
	const sums = new Uint32Array((w + 1) * (h + 1));
	for (let y = 0; y < h; y++) {
		let row = 0;
		for (let x = 0; x < w; x++) {
			const at = (y * w + x) * 4;
			const isEdge =
				(x + 1 < w && Math.abs(light(at) - light(at + 4)) > SEEN) ||
				(y + 1 < h && Math.abs(light(at) - light(at + w * 4)) > SEEN);
			if (isEdge) row++;
			sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1]! + row;
		}
	}
	return (rect) => {
		const column = (x: number) => Math.max(0, Math.min(w, Math.round(x * scale)));
		const line = (y: number) => Math.max(0, Math.min(h, Math.round(y * scale))) * (w + 1);
		const [left, right] = [column(rect.x), column(rect.x + rect.w)];
		const [top, bottom] = [line(rect.y), line(rect.y + rect.h)];
		const edges = sums[bottom + right]! - sums[bottom + left]! - sums[top + right]! + sums[top + left]!;
		return edges / Math.max(1, ((right - left) * (bottom - top)) / (w + 1));
	};
}

/** Settles once the browser showed what stands on the page now. */
function nextFrame(): Promise<void> {
	return new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
}
