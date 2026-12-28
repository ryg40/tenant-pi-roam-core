// Whether the right rail is open. With room for it, the person's own choice counts, and it is kept. Without the room, and
// while an artifact is open, the rail starts folded and opens over the content, and that choice is for now only.

import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { RailWidth, RightRailHidden, RightRailWidth } from "./hold.ts";
import { CONTENT_REM, RAIL, RIGHT_RAIL, useRailRem, useRem } from "./panel-width.ts";

/** How the right rail stands. */
export type RightRailFold = {
	readonly isOpen: boolean;
	/** Whether it stands over the content when it is open. */
	readonly isOver: boolean;
	readonly toggle: () => void;
	/** Folds a rail that is over the content; one with its own room stays. */
	readonly leave: () => void;
};

/** The fold of the right rail beside the parts of the window that show now. */
export function useRightRailFold(shows: {
	readonly rail: boolean;
	readonly beside: boolean;
	/** What is beside the coordinator is an artifact, which has the place of all other views. */
	readonly artifact: boolean;
}): RightRailFold {
	const [kept, keep] = usePageSlot(RightRailHidden);
	// A rail that the person made wider gives way down to its first width before this one folds.
	const rail = useRailRem(RailWidth, RAIL);
	const rightRail = useRailRem(RightRailWidth, RIGHT_RAIL);
	const isTight = useNarrowerThan(rightRail + (shows.rail ? rail : 0) + CONTENT_REM * (shows.beside ? 2 : 1));
	const why = shows.artifact ? "artifact" : isTight ? "room" : undefined;
	/** The reason for which it was opened over the content. With each new reason, the rail starts folded. */
	const [openFor, setOpenFor] = useState<typeof why>();
	if (openFor !== undefined && openFor !== why) setOpenFor(undefined);
	const leave = useCallback(() => setOpenFor(undefined), []);
	const isOver = why !== undefined;
	const isOpen = isOver ? openFor === why : kept === "shown";
	const toggle = useCallback(() => {
		if (isOver) setOpenFor(isOpen ? undefined : why);
		else keep(isOpen ? "hidden" : "shown");
	}, [isOver, isOpen, why, keep]);
	return useMemo(() => ({ isOpen, isOver, toggle, leave }), [isOpen, isOver, toggle, leave]);
}

/**
 * Whether the viewport, which the window fills, is narrower than `rem` in the text size of Pi Roam: known before the first
 * render.
 */
export function useNarrowerThan(rem: number): boolean {
	// Without the last digits, which the way from px to rem and back changes: a window with just the room has it.
	const query = `(width < ${(rem * useRem()).toFixed(2)}px)`;
	const subscribe = useCallback(
		(changed: () => void) => {
			const list = matchMedia(query);
			list.addEventListener("change", changed);
			return () => list.removeEventListener("change", changed);
		},
		[query],
	);
	return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}
