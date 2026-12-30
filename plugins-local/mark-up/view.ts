// How the picture lies on the stage: its size there, and where a place of it is on the screen.

import type { Rect } from "./state.ts";

export type Room = { readonly w: number; readonly h: number };

export type View = {
	/** Pixels of the screen for one pixel of the picture. */
	readonly scale: number;
	readonly left: number;
	readonly top: number;
	readonly w: number;
	readonly h: number;
};

/** The room around the picture. */
const PADDING = 12;
/** A small picture grows at most to this size. */
export const SCALE_MAX = 2;

/** The largest view of the part `crop` that fits into `room`. */
export function viewOf(room: Room, crop: Rect): View {
	const scale = Math.min((room.w - 2 * PADDING) / crop.w, (room.h - 2 * PADDING) / crop.h, SCALE_MAX);
	const [w, h] = [Math.round(crop.w * scale), Math.round(crop.h * scale)];
	return { scale, left: Math.round((room.w - w) / 2), top: Math.round((room.h - h) / 2), w, h };
}

/** Where `rect` of the picture is on the stage. */
export function onStage(rect: Rect, crop: Rect, { scale, left, top }: View): Rect {
	const [x, y] = [left + (rect.x - crop.x) * scale, top + (rect.y - crop.y) * scale];
	return { x, y, w: rect.w * scale, h: rect.h * scale };
}
