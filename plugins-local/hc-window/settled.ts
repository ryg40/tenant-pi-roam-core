// Stops a press that comes just after something on the page moved by itself: the finger was on its way to what was there
// before. It looks at where the panes and buttons are, not at why they moved: an agent that starts or ends, a head line
// that opens or folds, a button or a notice that comes, a longer count, a page that a change of a plugin mounted anew.

import {
	type DragEvent,
	type MouseEvent,
	type PointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";

/** How long after a part moved by itself a press on it still counts as meant for what was there before. */
const SETTLE_MS = 500;

/** A pane takes the keyboard by a press anywhere in it, so what it shows is no part of its own. */
const PANE = "[data-hc-pane]";
const PARTS = `${PANE}, a, button`;

/** A shorter move puts no other part under the finger; a button that is pressed may shrink a little. */
const STILL_PX = 4;

/** Where a part is, and when it last moved by itself. */
type Seen = { readonly place: DOMRect; readonly moved: number };

/** What a render of the page was made of. */
type Cause = {
	/** The place that the address names: the person changes it. */
	readonly address: string;
	/** What the person opened and closed: a new object for each change. */
	readonly arranged: object;
	/** What hc told: a new object for each change. */
	readonly live: object;
};

/**
 * The handlers for the element around the parts in `root`. A press on a part that moved or came by itself a moment ago
 * reaches no terminal and no button, and what is dropped on it goes nowhere. Then no terminal has the keyboard
 * (`release`), so what the person types for the one that they wanted goes nowhere.
 */
export function useSettled(root: RefObject<HTMLElement | null>, cause: Cause, release: () => void) {
	const parts = useRef(new WeakMap<Element, Seen>());
	const lastMove = useRef(Number.NEGATIVE_INFINITY);
	const lastCause = useRef<Cause>(undefined);
	const stopped = useRef(false);
	/** Notes where the parts are. `now`: the time for those that moved, or `undefined` when the person moved them. */
	const look = useCallback(
		(now: number | undefined) => {
			for (const part of root.current?.querySelectorAll(PARTS) ?? []) {
				if (part.parentElement?.closest(PANE)) continue;
				const place = part.getBoundingClientRect();
				const before = parts.current.get(part);
				if (before !== undefined && isNear(before.place, place)) continue;
				parts.current.set(part, { place, moved: now ?? before?.moved ?? Number.NEGATIVE_INFINITY });
				if (now !== undefined) lastMove.current = now;
			}
		},
		[root],
	);
	// After each render, before the browser shows it.
	useLayoutEffect(() => {
		const before = lastCause.current;
		lastCause.current = cause;
		const byPerson =
			before !== undefined &&
			(before.address !== cause.address || (before.arranged !== cause.arranged && before.live === cause.live));
		look(byPerson ? undefined : performance.now());
	});
	// What moves the parts without a render.
	useEffect(() => {
		const element = root.current;
		if (element === null) return;
		const onScroll = ({ target }: Event) => {
			if (target instanceof Element && target.closest(PANE) === null) look(undefined);
		};
		const resized = new ResizeObserver(() => look(performance.now()));
		resized.observe(element);
		element.addEventListener("scroll", onScroll, { capture: true, passive: true });
		return () => {
			resized.disconnect();
			element.removeEventListener("scroll", onScroll, { capture: true });
		};
	}, [root, look]);
	/** When the part under a press last moved. An open menu is outside of `root` and moves with its button. */
	const movedAt = (target: EventTarget) => {
		if (!(target instanceof Element) || !root.current?.contains(target)) return lastMove.current;
		const part = target.closest(PANE) ?? target.closest(PARTS);
		return (part && parts.current.get(part)?.moved) ?? Number.NEGATIVE_INFINITY;
	};
	/** Whether an event came too soon after the part under it moved: then it goes no further and the browser does nothing. */
	const isStopped = (event: PointerEvent | DragEvent) => {
		// The time when the person pressed, on the clock of `performance.now()`: a slow page handles a press late, and a
		// press that was made before the parts moved would else count as made long after.
		if (event.timeStamp - movedAt(event.target) >= SETTLE_MS) return false;
		event.stopPropagation();
		// Then the browser sends no `mousedown` either, which a program in the terminal can ask for. It opens no file.
		event.preventDefault();
		return true;
	};
	return {
		onPointerDownCapture: (event: PointerEvent) => {
			stopped.current = isStopped(event);
			if (stopped.current) release();
		},
		// A part that takes no files does not stop the browser from opening them, so this one does.
		onDragOverCapture: (event: DragEvent) => {
			if (isStopped(event)) event.dataTransfer.dropEffect = "none";
		},
		onDropCapture: (event: DragEvent) => {
			if (!isStopped(event)) return;
			release();
			// The part under it can still show that it takes the files. This tells it that the drag is over.
			event.target.dispatchEvent(new window.MouseEvent("dragleave", { bubbles: true }));
		},
		onClickCapture: (event: MouseEvent) => {
			// A click by a key has no press before it.
			if (!stopped.current || event.detail === 0) return;
			event.stopPropagation();
			event.preventDefault();
		},
	};
}

function isNear(a: DOMRect, b: DOMRect): boolean {
	return (
		Math.abs(a.left - b.left) < STILL_PX &&
		Math.abs(a.top - b.top) < STILL_PX &&
		Math.abs(a.right - b.right) < STILL_PX &&
		Math.abs(a.bottom - b.bottom) < STILL_PX
	);
}
