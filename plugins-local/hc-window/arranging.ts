// The person's changes of the shared layout: each goes to hc at once, shows on the page until hc answers, and then the
// page has the layout as hc has it. A change that was not made says why.

import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useRef, useState } from "react";
import type { HeldWindow } from "./hold.ts";
import type { Arranged, Change, Live, Tab, Why } from "./own.ts";

/** Why the last change was not made. */
export type Refusal = { readonly why: Why; readonly detail: string };

/** The changes that hc has not answered yet: all of one tab, made in the layout `of` that it had at the first one. */
type Waiting = { readonly of: Tab; readonly changes: readonly Change[]; readonly open: number };

/** A space move that hc has not answered yet. */
type SpaceWaiting = {
	readonly id: number;
	readonly machine: string | null;
	readonly space: string;
	readonly before: string | null;
};

/** A layout of a tab, and the changes to show in it. */
export type Sent = { readonly tab: Tab; readonly changes: readonly Change[] };

/** The person's changes of the shared layout. */
export type Arranging = {
	/** The layout that a tab had at the first change without an answer, and these changes; none: its layout of now. */
	readonly sentOf: (tab: Tab) => Sent;
	/** `live` with pending space moves applied, or `live` itself when none are out. */
	readonly spacesOf: (live: Live) => Live;
	/** Sends a change of a tab. Only an act of the person may call it. */
	readonly change: (tab: Tab, change: Change) => void;
	/** Moves a space before `before` (`null`: at the end of its machine's spaces). Only an act of the person may call it. */
	readonly moveSpace: (machine: string | null, space: string, before: string | null) => void;
	readonly refusal: Refusal | undefined;
};

/** No change, always the same object. */
export const NONE: readonly Change[] = [];

/** The person's changes, sent through `held`. `old`: there is no link now, so none is sent. */
export function useArranging(held: HeldWindow, old: boolean): Arranging {
	const action = useAction(held);
	const [waiting, setWaiting] = useState<Waiting>();
	const [spaceMoves, setSpaceMoves] = useState<readonly SpaceWaiting[]>([]);
	const [refusal, setRefusal] = useState<Refusal>();
	const nextMove = useRef(0);
	const answered = (answer: Arranged) => {
		setWaiting((now) => (now === undefined || now.open === 1 ? undefined : { ...now, open: now.open - 1 }));
		if (answer.kind === "refused") setRefusal({ why: answer.why, detail: answer.detail });
	};
	const spacesOf = useCallback((live: Live) => withMovedSpaces(live, spaceMoves), [spaceMoves]);
	return {
		sentOf: (tab) =>
			waiting?.of.id === tab.id ? { tab: waiting.of, changes: waiting.changes } : { tab, changes: NONE },
		spacesOf,
		change: (tab, change) => {
			setRefusal(old ? { why: "lost", detail: "" } : undefined);
			if (old) return;
			setWaiting((now) => {
				const open = (now?.open ?? 0) + 1;
				return now?.of.id === tab.id
					? { ...now, changes: [...now.changes, change], open }
					: { of: tab, changes: [change], open };
			});
			void action
				.overlap((ctx) => held.plain.arrange({ kind: "tab", tab: tab.id, change }, ctx))
				// Without an answer the change can have been made.
				.then((done) =>
					answered(done.kind === "done" ? done.value : { kind: "refused", why: "unknown", detail: done.error }),
				);
		},
		moveSpace: (machine, space, before) => {
			setRefusal(old ? { why: "lost", detail: "" } : undefined);
			if (old) return;
			const id = ++nextMove.current;
			setSpaceMoves((now) => [...now, { id, machine, space, before }]);
			void action
				.overlap((ctx) => held.plain.arrange({ kind: "space", machine, space, before }, ctx))
				// Without an answer the change can have been made.
				.then((done) => {
					setSpaceMoves((now) => now.filter((one) => one.id !== id));
					const answer: Arranged =
						done.kind === "done" ? done.value : { kind: "refused", why: "unknown", detail: done.error };
					if (answer.kind === "refused") setRefusal({ why: answer.why, detail: answer.detail });
				});
		},
		refusal,
	};
}

/** `live` with each pending space move applied inside its machine's block; `live` itself when nothing changes. */
function withMovedSpaces(live: Live, moves: readonly SpaceWaiting[]): Live {
	if (moves.length === 0) return live;
	const otherNames = new Set(live.machines.map(({ name }) => name));
	let spaces = live.spaces;
	for (const { machine, space, before } of moves) {
		const isSameMachine = (one: Live["spaces"][number]) =>
			one.kind === "space" && (machine === null ? !otherNames.has(one.machine) : one.machine === machine);
		const from = spaces.findIndex((one) => isSameMachine(one) && one.id === space);
		if (from < 0 || before === space) continue;
		const target =
			before === null
				? spaces.findLastIndex(isSameMachine) + 1
				: spaces.findIndex((one) => isSameMachine(one) && one.id === before);
		if (target < 0 || target === from + 1) continue;
		const item = spaces[from]!;
		const without = spaces.toSpliced(from, 1);
		const to = target > from ? target - 1 : target;
		spaces = without.toSpliced(to, 0, item);
	}
	return spaces === live.spaces ? live : { ...live, spaces };
}
