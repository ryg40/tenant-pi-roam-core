// The person's changes of the shared layout: each goes to hc at once, shows on the page until hc answers, and then the
// page has the layout as hc has it. A change that was not made says why.

import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { HeldWindow } from "./hold.ts";
import type { Arranged, Change, Tab, Why } from "./own.ts";

/** Why the last change was not made. */
export type Refusal = { readonly why: Why; readonly detail: string };

/** The changes that hc has not answered yet: all of one tab, made in the layout `of` that it had at the first one. */
type Waiting = { readonly of: Tab; readonly changes: readonly Change[]; readonly open: number };

/** A layout of a tab, and the changes to show in it. */
export type Sent = { readonly tab: Tab; readonly changes: readonly Change[] };

/** The person's changes of the shared layout. */
export type Arranging = {
	/** The layout that a tab had at the first change without an answer, and these changes; none: its layout of now. */
	readonly sentOf: (tab: Tab) => Sent;
	/** Sends a change of a tab. Only an act of the person may call it. */
	readonly change: (tab: Tab, change: Change) => void;
	readonly refusal: Refusal | undefined;
};

/** No change, always the same object. */
export const NONE: readonly Change[] = [];

/** The person's changes, sent through `held`. `old`: there is no link now, so none is sent. */
export function useArranging(held: HeldWindow, old: boolean): Arranging {
	const action = useAction(held);
	const [waiting, setWaiting] = useState<Waiting>();
	const [refusal, setRefusal] = useState<Refusal>();
	const answered = (answer: Arranged) => {
		setWaiting((now) => (now === undefined || now.open === 1 ? undefined : { ...now, open: now.open - 1 }));
		if (answer.kind === "refused") setRefusal({ why: answer.why, detail: answer.detail });
	};
	return {
		sentOf: (tab) =>
			waiting?.of.id === tab.id ? { tab: waiting.of, changes: waiting.changes } : { tab, changes: NONE },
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
				.overlap((ctx) => held.plain.arrange({ tab: tab.id, change }, ctx))
				// Without an answer the change can have been made.
				.then((done) =>
					answered(done.kind === "done" ? done.value : { kind: "refused", why: "unknown", detail: done.error }),
				);
		},
		refusal,
	};
}
