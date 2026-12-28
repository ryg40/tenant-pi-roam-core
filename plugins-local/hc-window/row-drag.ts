// A drag of a row in a list that scrolls, with a mouse, a pen or a finger. A plugin cannot import the drag of Pi Roam's
// pane layout (`apps/roam/plugins/layout/pane-drag.ts`), so this follows its rules: pointer events on the window, a
// capture, a start after some pixels, and an end without a drop at Escape or window blur. New here: the list scrolls
// near its edges.

/** How far in px a pointer moves before it drags from a handle. */
export const DRAG_START = 6;

/** How near in px to an edge the list scrolls, and its most px in a frame. */
const EDGE = 36;
const MOST = 12;

/** How far a pointer must move before a drag begins: in any direction, or vertically only. */
export type DragStart =
	| { readonly kind: "any"; readonly px: number }
	| { readonly kind: "vertical"; readonly px: number };

const DEFAULT_START: DragStart = { kind: "any", px: DRAG_START };

/** Active row drags past their start threshold (0 or 1 in practice). */
let activeDrags = 0;

/** Whether a row drag is active and owns `Escape`. */
export function isRowDragging(): boolean {
	return activeDrags > 0;
}

/** The press that a drag begins with. */
type Press = {
	readonly pointerId: number;
	readonly clientX: number;
	readonly clientY: number;
	readonly currentTarget: Element;
};

/**
 * Follows the drag that `press` begins: `moved` gets the height of the pointer, also while only the list moves below it,
 * and then `ended` whether the row was dropped. A press that moves nothing calls neither. Gives the way to stop it.
 */
export function followRowDrag(
	press: Press,
	scroller: Element,
	moved: (y: number) => void,
	ended: (dropped: boolean) => void,
	start: DragStart = DEFAULT_START,
): () => void {
	const { pointerId, clientX, clientY, currentTarget } = press;
	currentTarget.setPointerCapture(pointerId);
	let y = clientY;
	let frame: number | undefined;
	let dragging = false;
	const scroll = () => {
		const box = scroller.getBoundingClientRect();
		const over = y < box.top + EDGE ? y - box.top - EDGE : Math.max(0, y - box.bottom + EDGE);
		if (over !== 0) {
			scroller.scrollBy(0, Math.max(-MOST, Math.min(MOST, over / 3)));
			moved(y);
		}
		frame = requestAnimationFrame(scroll);
	};
	const pastStart = (event: PointerEvent) =>
		start.kind === "vertical"
			? Math.abs(event.clientY - clientY) >= start.px
			: Math.hypot(event.clientX - clientX, event.clientY - clientY) >= start.px;
	const move = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		if (!dragging) {
			if (!pastStart(event)) return;
			dragging = true;
			activeDrags += 1;
			y = event.clientY;
			frame = requestAnimationFrame(scroll);
		} else {
			y = event.clientY;
		}
		moved(y);
	};
	const stop = () => {
		if (dragging) {
			dragging = false;
			activeDrags -= 1;
		}
		if (frame !== undefined) {
			cancelAnimationFrame(frame);
			frame = undefined;
		}
		window.removeEventListener("pointermove", move, true);
		window.removeEventListener("pointerup", up, true);
		window.removeEventListener("pointercancel", cancel, true);
		window.removeEventListener("keydown", key, true);
		window.removeEventListener("blur", blur);
		if (currentTarget.hasPointerCapture(pointerId)) currentTarget.releasePointerCapture(pointerId);
	};
	const end = (dropped: boolean) => {
		const hasDragged = dragging;
		stop();
		if (hasDragged) ended(dropped);
	};
	const up = (event: PointerEvent) => {
		if (event.pointerId === pointerId) end(true);
	};
	const cancel = (event: PointerEvent) => {
		if (event.pointerId === pointerId) end(false);
	};
	const blur = () => end(false);
	const key = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !dragging) return;
		// Only for the drag: the rail, the drawer, and the active terminal stay untouched.
		event.preventDefault();
		event.stopPropagation();
		event.stopImmediatePropagation();
		end(false);
	};
	window.addEventListener("pointermove", move, true);
	window.addEventListener("pointerup", up, true);
	window.addEventListener("pointercancel", cancel, true);
	window.addEventListener("keydown", key, true);
	// Target phase only: capture would fire when a child element blurs (for example opening a space on press).
	window.addEventListener("blur", blur);
	return stop;
}
