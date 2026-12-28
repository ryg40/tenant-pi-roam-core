// Debounced browser-storage draft persistence for Walkr's iframe: 300 ms debounced Compare drafts capturing
// `(sessionId, snapshot)` at mutation time (flushed on switch, submit, hidden, `pagehide`, and close), plus a shared
// debounced write scheduler for Feedback/Splice drafts and stored-draft pruning for off-screen settled Feedback answers.

import {
	type CompareDraftData,
	clearSubmittedFeedback,
	FEEDBACK_ROUND,
	type FeedbackDraftItemLike,
	type FeedbackViewLike,
	feedbackDocFromRespondBody,
	noteMatches,
	parseFeedbackItems,
	readCommentsAndMarks,
	readFeedbackResponses,
	reconcileSpliceMap,
	reconcileStoredFeedbackDoc,
	reconcileStoredFeedbackItem,
	type UnsentEmitter,
} from "./reconcile.ts";
import type { PersonStore, StorageLike } from "./store.ts";

const DEBOUNCE_MS = 300;
const draftKey = (sessionId: string) => `walkr-compare:draft:${encodeURIComponent(sessionId)}`;
const feedbackDraftKey = (sessionId: string) => `walkr-feedback:draft:${sessionId}`;
const compareTimerKey = (sessionId: string) => `cmp:${sessionId}`;

const snapshotDraft = (draft: CompareDraftData): CompareDraftData => ({
	pick: draft.pick,
	none: draft.none,
	next: draft.next,
	chose: draft.chose,
	note: draft.note,
	comments: { ...draft.comments },
	pickr: draft.pickr.map((mark) => ({ ...mark })),
});

/** Zero-allocation field-by-field comparison so unchanged edits skip cloning and storage writes. */
function sameCompareDraft(a: CompareDraftData, b: CompareDraftData): boolean {
	if (a.pick !== b.pick || a.none !== b.none || a.next !== b.next || a.chose !== b.chose || a.note !== b.note)
		return false;
	const keys = Object.keys(a.comments);
	if (keys.length !== Object.keys(b.comments).length || a.pickr.length !== b.pickr.length) return false;
	for (const k of keys) if (a.comments[k] !== b.comments[k]) return false;
	return a.pickr.every((ma, i) => {
		const mb = b.pickr[i]!;
		return (
			ma.optionId === mb.optionId &&
			ma.component === mb.component &&
			ma.path === mb.path &&
			ma.comment === mb.comment &&
			(ma.text ?? "") === (mb.text ?? "")
		);
	});
}

const hasCompareContent = (draft: CompareDraftData): boolean =>
	draft.pick !== null ||
	draft.none ||
	(draft.next !== "" && draft.next !== FEEDBACK_ROUND) ||
	draft.note.trim() !== "" ||
	draft.pickr.length > 0 ||
	Object.values(draft.comments).some((v) => v.trim() !== "");

/** Reads a JSON object from browser storage; returns `null` when missing or unreadable. */
function readJson(storage: StorageLike, key: string): Record<string, unknown> | null {
	const raw = storage.getItem(key);
	if (raw === null) return null;
	try {
		const doc = JSON.parse(raw) as unknown;
		return doc && typeof doc === "object" ? (doc as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** Parses an untrusted JSON object from `localStorage` into a validated Compare draft. */
function parseCompareDraft(rec: Record<string, unknown> | null): CompareDraftData | null {
	if (rec === null) return null;
	return {
		pick: typeof rec.pick === "string" ? rec.pick : null,
		none: rec.none === true,
		next: typeof rec.next === "string" ? rec.next : "",
		chose: rec.chose === true,
		note: typeof rec.note === "string" ? rec.note : "",
		...readCommentsAndMarks(rec),
	};
}

/** Creates the debounced draft saver and reconciliation adapters bound to `store` and `emit`. */
export function createDraftManager(
	win: Window,
	store: PersonStore,
	emit: UnsentEmitter,
	retryUnsent: () => boolean = () => false,
) {
	const timers = new Map<
		string,
		{ readonly write: () => void; readonly timer: number; readonly snapshot?: CompareDraftData }
	>();
	const lastKnown = new Map<string, CompareDraftData>();
	const failed = new Map<string, CompareDraftData>();
	let storageListener: ((ok: boolean) => void) | undefined;

	const writeSnapshot = (sessionId: string, snapshot: CompareDraftData): boolean => {
		if (!hasCompareContent(snapshot)) {
			store.local.removeItem(draftKey(sessionId));
			failed.delete(sessionId);
			storageListener?.(true);
			return true;
		}
		try {
			store.local.setItem(draftKey(sessionId), JSON.stringify(snapshot));
			failed.delete(sessionId);
			storageListener?.(true);
			return true;
		} catch {
			failed.set(sessionId, snapshot);
			storageListener?.(false);
			return false;
		}
	};

	const takeTimer = (key: string) => {
		const entry = timers.get(key);
		if (entry === undefined) return undefined;
		win.clearTimeout(entry.timer);
		timers.delete(key);
		return entry;
	};
	const cancelKey = (key: string): void => void takeTimer(key);
	const flushKey = (key: string): void => takeTimer(key)?.write();

	const schedule = (key: string, write: () => void, snapshot?: CompareDraftData): void => {
		cancelKey(key);
		const timer = win.setTimeout(() => {
			timers.delete(key);
			write();
		}, DEBOUNCE_MS);
		timers.set(key, snapshot === undefined ? { write, timer } : { write, timer, snapshot });
	};

	const flush = (sessionId?: string | null): void => {
		if (sessionId !== undefined && sessionId !== null) {
			const key = compareTimerKey(sessionId);
			if (timers.has(key)) flushKey(key);
			else {
				const retry = failed.get(sessionId);
				if (retry !== undefined) writeSnapshot(sessionId, retry);
			}
			return;
		}
		for (const key of [...timers.keys()]) flushKey(key);
		for (const [id, retry] of [...failed.entries()]) writeSnapshot(id, retry);
	};

	const load = (sessionId: string | null): CompareDraftData | null => {
		if (!sessionId) return null;
		const inMemory = timers.get(compareTimerKey(sessionId))?.snapshot ?? failed.get(sessionId);
		if (inMemory !== undefined) {
			lastKnown.set(sessionId, inMemory);
			return snapshotDraft(inMemory);
		}
		const parsed = parseCompareDraft(readJson(store.local, draftKey(sessionId)));
		if (parsed !== null) lastKnown.set(sessionId, parsed);
		else lastKnown.delete(sessionId);
		return parsed === null ? null : snapshotDraft(parsed);
	};

	const restore = (sessionId: string | null, fromFeedback: string, feedbackRound: string): CompareDraftData | null => {
		const saved = load(sessionId);
		if (saved === null || !sessionId) return null;
		const restored = { ...saved, next: saved.next && saved.next !== feedbackRound ? saved.next : fromFeedback };
		lastKnown.set(sessionId, snapshotDraft(restored));
		return restored;
	};

	const remove = (sessionId: string | null): void => {
		if (!sessionId) return;
		cancelKey(compareTimerKey(sessionId));
		lastKnown.delete(sessionId);
		failed.delete(sessionId);
		store.local.removeItem(draftKey(sessionId));
	};

	const readStoredCompare = (sessionId: string | null): CompareDraftData | null =>
		sessionId ? parseCompareDraft(readJson(store.local, draftKey(sessionId))) : null;

	const saveCompare = (sessionId: string, draft: CompareDraftData): void => {
		cancelKey(compareTimerKey(sessionId));
		const snapshot = snapshotDraft(draft);
		lastKnown.set(sessionId, snapshot);
		writeSnapshot(sessionId, snapshot);
	};

	const touch = (sessionId: string | null, draft: CompareDraftData | null): void => {
		if (!sessionId || draft === null) return;
		const prev = lastKnown.get(sessionId);
		const same = prev !== undefined && sameCompareDraft(prev, draft);
		if (same && !failed.has(sessionId)) return;
		const snapshot = snapshotDraft(draft);
		lastKnown.set(sessionId, snapshot);
		if (prev === undefined && !hasCompareContent(draft)) return;
		schedule(compareTimerKey(sessionId), () => writeSnapshot(sessionId, snapshot), snapshot);
	};

	const writeStored = (storage: StorageLike, key: string, value: unknown): void => {
		try {
			storage.setItem(key, JSON.stringify(value));
			if (storage === store.local) storageListener?.(true);
		} catch {
			if (storage === store.local) storageListener?.(false);
		}
	};

	const editStored = (storage: StorageLike, key: string, edit: (doc: Record<string, unknown>) => unknown): void => {
		const doc = readJson(storage, key);
		if (doc === null) return;
		const next = edit(doc);
		if (next === undefined) return;
		if (next === null) storage.removeItem(key);
		else writeStored(storage, key, next);
	};

	const readFeedbackDoc = (sessionId: string) => readJson(store.local, feedbackDraftKey(sessionId));

	const feedbackDocHasContent = (doc: Readonly<Record<string, unknown>>): boolean => {
		const items =
			doc.items && typeof doc.items === "object" ? (doc.items as Record<string, Record<string, unknown>>) : null;
		return (
			(typeof doc.note === "string" && doc.note.trim() !== "") ||
			Object.values(items ?? {}).some(
				(d) =>
					Boolean(d?.pick) ||
					d?.includeBatch === true ||
					(typeof d?.comment === "string" && d.comment.trim() !== "") ||
					(Array.isArray(d?.pickr) && d.pickr.length > 0),
			)
		);
	};

	const readFeedbackNote = (sessionId: string): string | null => {
		const doc = readFeedbackDoc(sessionId);
		return doc !== null && typeof doc.note === "string" ? doc.note : null;
	};

	/** Clears a delivered or stripped batch note from the stored Feedback draft only when it matches `sentNote`. */
	const clearFeedbackNote = (sessionId: string, sentNote: string | undefined): void => {
		if (!sessionId || typeof sentNote !== "string" || sentNote.trim() === "") return;
		editStored(store.local, feedbackDraftKey(sessionId), (doc) => {
			if (typeof doc.note !== "string" || !noteMatches(doc.note, sentNote)) return undefined;
			doc.note = "";
			return feedbackDocHasContent(doc) ? doc : null;
		});
	};

	/** Reconciles and removes settled Feedback/Splice responses (matching round/actionId) and matching batch note. */
	const pruneFeedbackDraft = (
		sessionId: string,
		body: Readonly<Record<string, unknown>> | undefined,
		options?: {
			readonly keepNote?: boolean;
			readonly heldView?: FeedbackViewLike | null;
			readonly labelView?: FeedbackViewLike | null;
			readonly accepted?: boolean;
		},
	): boolean => {
		if (body === undefined) return true;
		const responses = readFeedbackResponses(body);
		const sentNote =
			!options?.keepNote && typeof body.note === "string" && body.note.trim() !== "" ? body.note : null;
		let stripOk = true;

		editStored(store.local, feedbackDraftKey(sessionId), (doc) => {
			let changed = false;
			const items =
				doc.items && typeof doc.items === "object" ? (doc.items as Record<string, Record<string, unknown>>) : null;
			for (const ref of responses) {
				const d = items?.[ref.itemId];
				if (d && typeof d === "object" && (d.round === undefined || d.round === ref.round)) {
					if (
						!reconcileStoredFeedbackItem(
							sessionId,
							d,
							ref,
							options?.heldView ?? null,
							options?.labelView ?? null,
							options?.accepted === true,
							emit,
						)
					) {
						stripOk = false;
					}
					delete items![ref.itemId];
					changed = true;
				}
			}
			if (sentNote !== null && typeof doc.note === "string" && noteMatches(doc.note, sentNote)) {
				doc.note = "";
				changed = true;
			}
			if (!changed) return undefined;
			return feedbackDocHasContent(doc) ? doc : null;
		});

		const actionId = typeof body.actionId === "string" ? body.actionId : null;
		if (responses.length > 0 && actionId !== null) {
			const targets = new Set(responses.map((r) => `${r.itemId}/${r.round}`));
			editStored(store.session, `walkr-feedback:splice:${sessionId}`, (doc) => {
				if (!Array.isArray(doc.drafts)) return undefined;
				const next = doc.drafts.filter(
					(e) =>
						!(
							Array.isArray(e) &&
							typeof e[0] === "string" &&
							targets.has(e[0]) &&
							Boolean(e[1]) &&
							typeof e[1] === "object" &&
							(e[1] as Record<string, unknown>).sent === actionId
						),
				);
				return next.length === doc.drafts.length ? undefined : { ...doc, drafts: next };
			});
		}
		return stripOk;
	};

	const rescueFeedbackRefusal = (
		body: Readonly<Record<string, unknown>> | undefined,
		labelView: FeedbackViewLike,
		where: "on" | "off",
	): boolean => {
		const stored = readFeedbackDoc(labelView.sessionId);
		const sent = feedbackDocFromRespondBody(body);
		if (stored === null && where === "off") {
			if (feedbackDocHasContent(sent)) writeStored(store.local, feedbackDraftKey(labelView.sessionId), sent);
			return true;
		}
		const heldNote = typeof stored?.note === "string" ? stored.note : "";
		return reconcileStoredFeedbackDoc(sent, parseFeedbackItems(stored), heldNote, labelView, emit);
	};

	return {
		load,
		restore,
		remove,
		readStoredCompare,
		saveCompare,
		touch,
		flush,
		schedule,
		flushKey,
		cancelKey,
		noteMatches,
		emit,
		retryUnsent,
		hasFailed: () =>
			failed.size > 0 ||
			store.hasLocalFallback("walkr-feedback:draft:") ||
			store.hasLocalFallback("walkr-compare:pending:"),
		readFeedbackNote,
		clearFeedbackNote,
		pruneFeedbackDraft,
		rescueFeedbackRefusal,
		reconcileFeedbackDoc: (drafts: Record<string, FeedbackDraftItemLike>, note: string, view: FeedbackViewLike) => {
			const doc = readFeedbackDoc(view.sessionId);
			return doc === null || reconcileStoredFeedbackDoc(doc, drafts, note, view, emit);
		},
		setListeners: (onStorage: (ok: boolean) => void) => {
			storageListener = onStorage;
		},
		clearSubmittedFeedback: (
			drafts: Parameters<typeof clearSubmittedFeedback>[0],
			note: string,
			view: Parameters<typeof clearSubmittedFeedback>[2],
			round: Parameters<typeof clearSubmittedFeedback>[3],
		) => {
			flushKey("fb");
			return clearSubmittedFeedback(drafts, note, view, round, emit, readFeedbackDoc(view.sessionId));
		},
		reconcileSpliceMap: (
			drafts: Parameters<typeof reconcileSpliceMap>[0],
			view: Parameters<typeof reconcileSpliceMap>[1],
			confirmed: ReadonlySet<string>,
			find: Parameters<typeof reconcileSpliceMap>[3],
			round: Parameters<typeof reconcileSpliceMap>[4],
		) => reconcileSpliceMap(drafts, view, confirmed, find, round, emit),
	};
}
