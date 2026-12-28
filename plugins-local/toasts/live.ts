// Screen-reader announcements and non-clobbering live-region queue for `tenant.toasts`.

import type { StackToast, ToastStackState } from "./queue.ts";
import type { Toast } from "./slot.ts";

type LiveAnnouncement = { readonly id: string; readonly seq: number; readonly text: string };

/** Polite and assertive live-region entries plus monotonic sequence counter. */
export type LiveRegionState = {
	readonly polite: readonly LiveAnnouncement[];
	readonly assertive: readonly LiveAnnouncement[];
	readonly nextSeq: number;
};

/** Empty initial live-region state. */
export const EMPTY_LIVE: LiveRegionState = { polite: [], assertive: [], nextSeq: 0 };

/** Uppercase eyebrow text without forcing screen readers to spell letters out. */
export function eyebrowText(toast: Toast, kindLabel: string): string {
	const tag = toast.tag?.trim() || kindLabel;
	const source = toast.source.name.trim();
	return source === "" ? tag : `${source} · ${tag}`;
}

/** Spoken live-region announcement for one toast. */
export function announcementText(toast: Toast, kindLabel: string): string {
	return [eyebrowText(toast, kindLabel), toast.title.trim(), toast.body?.trim() ?? ""].filter(Boolean).join(". ");
}

/** Prunes inactive live-region entries and appends unseen announcements (including waiting failures) once. */
export function syncLive(live: LiveRegionState, state: ToastStackState, announce: (toast: Toast) => string) {
	const active = state.shown.filter((e) => !e.exiting);
	const politeKeep = new Set(active.filter((e) => e.toast.kind !== "failed").map((e) => e.toast.id));
	const assertiveKeep = new Set(
		[...active, ...state.waiting].filter((e) => e.toast.kind === "failed").map((e) => e.toast.id),
	);
	const polite = live.polite.filter((one) => politeKeep.has(one.id));
	const assertive = live.assertive.filter((one) => assertiveKeep.has(one.id));
	let liveChanged = polite.length !== live.polite.length || assertive.length !== live.assertive.length;
	let nextSeq = live.nextSeq;

	const speakAll = (entries: readonly StackToast[], include: (e: StackToast) => boolean) => {
		let changed = false;
		const next = [...entries];
		// Speak oldest-first so concurrent arrivals read in order.
		for (let i = next.length - 1; i >= 0; i -= 1) {
			const entry = next[i];
			if (!include(entry)) continue;
			const isFailed = entry.toast.kind === "failed";
			const text = announce(entry.toast);
			const key = `${isFailed ? "a" : "p"}:${text}`;
			if (entry.spoken === key) continue;
			liveChanged = changed = true;
			const target = isFailed ? assertive : polite;
			const idx = target.findIndex((one) => one.id === entry.toast.id);
			if (idx !== -1) target.splice(idx, 1);
			target.push({ id: entry.toast.id, seq: ++nextSeq, text });
			next[i] = { ...entry, spoken: key };
		}
		return changed ? next : entries;
	};

	const waiting = speakAll(state.waiting, (e) => e.toast.kind === "failed");
	const shown = speakAll(state.shown, (e) => !e.exiting);
	return {
		live: liveChanged ? { polite, assertive, nextSeq } : live,
		state: shown !== state.shown || waiting !== state.waiting ? { ...state, shown, waiting } : state,
	};
}
