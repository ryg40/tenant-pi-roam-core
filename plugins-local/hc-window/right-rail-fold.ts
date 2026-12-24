// Whether the right rail is open. With room for it, the person's own choice counts, and it is kept. Without the room, and
// while an artifact is open, the rail starts folded and opens over the content, and that choice is for now only.

import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useState, useSyncExternalStore } from "react";
import { RightRailHidden } from "./hold.ts";

/** The widths in rem of what stands side by side (`desk.module.css`, `right-rail.module.css`, `beside-width.ts`). */
const WIDTH = { rail: 18, rightRail: 16.25, terminals: 20, beside: 20 } as const;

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
	const isTight = useNarrowerThan(
		WIDTH.rightRail + WIDTH.terminals + (shows.rail ? WIDTH.rail : 0) + (shows.beside ? WIDTH.beside : 0),
	);
	const why = shows.artifact ? "artifact" : isTight ? "room" : undefined;
	/** The reason for which it was opened over the content. With each new reason, the rail starts folded. */
	const [openFor, setOpenFor] = useState<typeof why>();
	if (openFor !== undefined && openFor !== why) setOpenFor(undefined);
	const leave = useCallback(() => setOpenFor(undefined), []);
	const isOver = why !== undefined;
	const isOpen = isOver ? openFor === why : kept === "shown";
	return {
		isOpen,
		isOver,
		toggle: () => {
			if (isOver) setOpenFor(isOpen ? undefined : why);
			else keep(isOpen ? "hidden" : "shown");
		},
		leave,
	};
}

/** Whether the viewport, which the window fills, is narrower than `rem`: known before the first render. */
function useNarrowerThan(rem: number): boolean {
	const query = `(width < ${rem}rem)`;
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
