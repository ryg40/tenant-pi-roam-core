// Synchronizes Walkr's `(archiveView, selected)` state with Pi Roam's address. Walkr's own `address()` is silenced
// so the frame's history never changes; instead the end of every draw compares against the last known place.

import type { WalkrShown } from "./types.ts";

export type PlaceSync = {
	readonly initial: () => { readonly archiveView: boolean; readonly selected: string | null };
	readonly markReplace: () => void;
	readonly afterRender: (archiveView: boolean, selected: string | null) => void;
	readonly runFromHost: (apply: () => void) => void;
};

/** Creates the place synchronizer initialized from Pi Roam's `initialPlace` before Walkr's first draw. */
export function createPlaceSync(
	initialPlace: WalkrShown,
	onPlace: (place: WalkrShown, replace: boolean) => void,
): PlaceSync {
	let lastArchiveView = initialPlace.kind === "archive";
	let lastSelected = initialPlace.kind === "session" ? initialPlace.id : null;
	let applying = false;
	let replaceNext = false;

	return {
		initial: () => ({ archiveView: lastArchiveView, selected: lastSelected }),
		markReplace: () => {
			replaceNext = true;
		},
		afterRender: (archiveView: boolean, selected: string | null) => {
			const replace = replaceNext;
			replaceNext = false;
			if (applying) {
				lastArchiveView = archiveView;
				lastSelected = selected;
				return;
			}
			const selectedChanged = selected !== lastSelected;
			const archiveChanged = archiveView !== lastArchiveView;
			if (!selectedChanged && !archiveChanged) return;
			lastArchiveView = archiveView;
			lastSelected = selected;
			const next: WalkrShown =
				selectedChanged && selected !== null
					? { kind: "session", id: selected }
					: archiveView
						? { kind: "archive" }
						: { kind: "listed" };
			onPlace(next, replace);
		},
		runFromHost: (apply: () => void) => {
			applying = true;
			try {
				apply();
			} finally {
				applying = false;
			}
		},
	};
}
