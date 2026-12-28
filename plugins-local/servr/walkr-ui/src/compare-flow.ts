// Runtime session flow helpers for Walkr's bundled Compare/Feedback shell: submit/respond settlement, fast open of a
// known row, `/seen` updates, parallel history/archive reads, independent storage alert state, host-result reporting,
// joining in-flight host POSTs across remounts, and Compare/Feedback draft reconciliation.

import type { createDraftManager } from "./drafts.ts";
import { actionRequestOf, type PendingItem, type PendingStore, pendingItemFromAction } from "./pending.ts";
import {
	type CompareDraftData,
	type CompareResultLike,
	type CompareViewLike,
	draftFromSubmitBody,
	FEEDBACK_ROUND,
	type FeedbackViewLike,
	reconcileCompareDraft,
	reconcileFeedbackRespondBody,
	sameCompareSubmitWords,
} from "./reconcile.ts";
import { setDrawnView } from "./show-page.ts";
import type { WalkrResultHost } from "./types.ts";

/** Walkr's own browser-storage warning text (matches `DRAFT_STORAGE_ERROR` in `feedback.js`). */
export const DRAFT_STORAGE_ERROR = "Browser storage did not save your draft. Keep this tab open until you submit.";

type ViewMeta = { readonly updatedAt?: string; readonly revision: number; readonly isNew?: boolean };

export type CompareView = CompareViewLike &
	ViewMeta & { readonly sessionId: string; readonly status?: string; readonly result?: CompareResultLike | null };

export type FeedbackView = FeedbackViewLike & ViewMeta;

export type RowLike = {
	readonly ref: string;
	readonly sessionId: string;
	readonly error?: string;
};

export type CallFn = (
	route: string,
	options?: { readonly method?: string; readonly body?: string; readonly retry?: boolean },
) => Promise<Record<string, unknown>>;

export type FeedbackUiLike = {
	readonly clear: () => void;
	readonly isFeedbackAlert: (text: string) => boolean;
	readonly noteOf: (sessionId: string) => string | null;
	readonly noteDelivered: (sessionId: string, sentNote?: string) => void;
	readonly saveDraft: (sessionId: string) => boolean;
};

export type CompareShell = {
	readonly isClosed: () => boolean;
	readonly getSelected: () => string | null;
	readonly titleOf: (sessionId: string) => string;
	readonly getView: () => CompareView | null;
	readonly setView: (v: CompareView | null) => void;
	readonly getFeedbackView: () => FeedbackView | null;
	readonly setFeedbackView: (v: FeedbackView | null) => void;
	readonly setRecord: (r: RowLike | null) => void;
	readonly setLoaded: (v: string) => void;
	readonly getDraft: () => CompareDraftData;
	readonly resetDraft: () => void;
	readonly getPending: () => PendingItem | null;
	readonly setPending: (item: PendingItem) => void;
	readonly clearPending: (item: PendingItem) => void;
	readonly getBusy: () => boolean;
	readonly setBusy: (v: boolean) => void;
	readonly getError: () => string;
	readonly setError: (v: string) => void;
	readonly drawAlert: () => void;
	readonly nextGeneration: () => number;
	readonly getGeneration: () => number;
	readonly call: CallFn;
	readonly feedbackCall: CallFn;
	readonly ensureFeedbackUi: () => Promise<FeedbackUiLike | null>;
	readonly getFeedbackUi: () => FeedbackUiLike | null;
	readonly render: () => void;
	readonly load: () => Promise<void>;
	readonly isCompare: (row: RowLike) => boolean;
	readonly isFeedback: (row: RowLike) => boolean;
	readonly notSaved: ReadonlySet<string>;
	readonly listErrorPrefix: () => string;
};

type Drafts = ReturnType<typeof createDraftManager>;
type SendOptions = { readonly isRetry?: boolean; readonly title?: string; readonly joining?: boolean };

/** Verifies Walkr's per-operation save receipt on a 200 answer (trust boundary: server JSON body). */
function hasReceipt(item: PendingItem, result: Record<string, unknown> | undefined): boolean {
	if (!result || typeof result !== "object") return false;
	switch (item.op) {
		case "submit":
		case "respond":
			return result.outcome === "submitted" || result.outcome === "already-submitted";
		case "expand": {
			const exp = result.expand as Record<string, unknown> | null | undefined;
			return (
				typeof exp === "object" &&
				exp !== null &&
				typeof item.body?.itemId === "string" &&
				exp.itemId === item.body.itemId &&
				typeof exp.actionId === "string" &&
				exp.actionId.trim() !== ""
			);
		}
		case "splice":
			return typeof item.body?.actionId === "string" && result.actionId === item.body.actionId;
		default:
			return true;
	}
}

/** Binds Pi Roam's session flow operations to Walkr's `bootCompare` state. */
export function createCompareFlow(
	drafts: Drafts,
	pendingStore: PendingStore,
	shell: CompareShell,
	resultHost: WalkrResultHost,
) {
	const inFlight = new Set<string>();
	let tooLargeSession: string | null = null;
	let storageFailed = false;
	const reportSelected = (sessionId: string | null) =>
		resultHost.select(
			sessionId,
			actionRequestOf(shell.getPending()),
			sessionId === null ? "" : shell.titleOf(sessionId),
		);
	reportSelected(shell.getSelected());

	const compareKey = (v: CompareView) => `${v.sessionId}/${v.updatedAt}/${v.isNew}`;
	const feedbackKey = (v: FeedbackView) => `feedback:${v.sessionId}/${v.updatedAt}/${v.revision}/${v.isNew}`;

	const setViewState = (isFb: boolean, v: CompareView | FeedbackView) => {
		if (isFb) {
			shell.setFeedbackView(v as FeedbackView);
			shell.setLoaded(feedbackKey(v as FeedbackView));
		} else {
			shell.setView(v as CompareView);
			shell.setLoaded(compareKey(v as CompareView));
		}
	};

	const reportStorage = (ok: boolean) => {
		if (shell.isClosed()) return;
		if (ok && (!storageFailed || drafts.hasFailed() || !drafts.retryUnsent())) return;
		if (storageFailed === !ok) return;
		storageFailed = !ok;
		shell.drawAlert();
	};

	drafts.setListeners(reportStorage);

	const alertText = (): string =>
		[shell.getError(), storageFailed ? DRAFT_STORAGE_ERROR : ""].filter(Boolean).join("\n");

	const onSelect = (sessionId: string | null) => {
		tooLargeSession = null;
		reportSelected(sessionId);
		const cur = shell.getError();
		if (
			cur !== "" &&
			(Boolean(shell.getFeedbackUi()?.isFeedbackAlert(cur)) || cur.startsWith(shell.listErrorPrefix()))
		) {
			shell.setError("");
		}
	};

	const reconcileAgainstDraft = (
		sessionId: string,
		candidate: CompareDraftData,
		held: CompareDraftData,
		labelView: CompareViewLike,
	) => {
		const normalized = candidate.next === FEEDBACK_ROUND ? { ...candidate, next: "" } : candidate;
		// Empty string cannot match any optionId or null ("No option fits"), so an unchosen draft never hides a pick.
		const heldResult: CompareResultLike = {
			pick: held.none ? null : (held.pick ?? ""),
			note: held.note,
			nextRound: held.next || null,
			comments: held.comments,
			pickr: held.pickr,
		};
		if (!reconcileCompareDraft(sessionId, normalized, labelView, heldResult, drafts.emit)) {
			reportStorage(drafts.retryUnsent());
		}
	};

	const reconcileCompare = (
		sessionId: string,
		candidate: CompareDraftData | null,
		targetView: CompareViewLike | null,
		result: CompareResultLike | null | undefined,
		source: "submit" | "view",
	): void => {
		if (!result) return;
		drafts.flush(sessionId);
		let stripOk = candidate === null || reconcileCompareDraft(sessionId, candidate, targetView, result, drafts.emit);
		const stored = drafts.readStoredCompare(sessionId);
		if (stored !== null) {
			const storedDraft = stored.next === FEEDBACK_ROUND ? { ...stored, next: "" } : stored;
			const same =
				candidate !== null &&
				sameCompareSubmitWords(storedDraft, candidate) &&
				(storedDraft.next === candidate.next || (source === "submit" && candidate.next === ""));
			if (!same && !reconcileCompareDraft(sessionId, storedDraft, targetView, result, drafts.emit)) {
				stripOk = false;
			}
		}
		drafts.remove(sessionId);
		if (sessionId === shell.getSelected()) shell.resetDraft();
		reportStorage(stripOk ? true : drafts.retryUnsent());
	};

	const markSeen = (fn: CallFn, wanted: string, isFb: boolean) => {
		void fn(`/sessions/${wanted}/seen`, { method: "POST", body: "{}" })
			.then((ans) => {
				if (shell.isClosed() || shell.getSelected() !== wanted || shell.getBusy() || inFlight.has(wanted)) return;
				const next = ans.view as (CompareView | FeedbackView) | undefined;
				const cur = isFb ? shell.getFeedbackView() : shell.getView();
				if (!next || next.sessionId !== wanted || cur?.sessionId !== wanted || next.revision < cur.revision) return;
				const replay = (ans.result as { readonly replay?: unknown } | undefined)?.replay;
				const seenOnly =
					next.status === cur.status &&
					((replay === false && next.revision === cur.revision + 1) ||
						(replay === true && next.revision === cur.revision));
				if (seenOnly) {
					setViewState(isFb, next);
				} else {
					if (isFb) applyFeedback(wanted, next as FeedbackView);
					else applyCompare(wanted, next as CompareView);
					shell.render();
				}
			})
			.catch(() => {});
	};

	const applyCompare = (wanted: string, fresh: CompareView) => {
		if (fresh.status !== "open" && !pendingStore.read(wanted)) {
			const raw = wanted === shell.getSelected() ? shell.getDraft() : drafts.load(wanted);
			// An unsubmitted draft's default `@feedback` is never an explicit Next round click.
			const candidate = raw === null ? null : { ...raw, next: raw.next === FEEDBACK_ROUND ? "" : raw.next };
			reconcileCompare(wanted, candidate, fresh, fresh.result, "view");
		}
		shell.setFeedbackView(null);
		setViewState(false, fresh);
		if (fresh.title) resultHost.select(wanted, null, fresh.title);
		if (fresh.isNew) markSeen(shell.call, wanted, false);
	};

	const applyFeedback = (wanted: string, fresh: FeedbackView) => {
		shell.setView(null);
		setViewState(true, fresh);
		if (fresh.title) resultHost.select(wanted, null, fresh.title);
		if (fresh.isNew) markSeen(shell.feedbackCall, wanted, true);
	};

	const clearPending = (item: PendingItem, title: string) => {
		shell.clearPending(item);
		if (!shell.isClosed() && item.sessionId === shell.getSelected()) {
			const next = actionRequestOf(shell.getPending());
			if (next !== null) resultHost.select(item.sessionId, next, title);
		}
	};

	const send = async (
		item: PendingItem,
		{ isRetry = false, title: fallbackTitle = "", joining = false }: SendOptions = {},
	) => {
		shell.nextGeneration();
		const title = shell.titleOf(item.sessionId) || fallbackTitle;
		const action = actionRequestOf(item);
		if (action !== null) resultHost.begin({ request: action, title, isRetry });
		const submitCompareView =
			item.mode !== "feedback" && shell.getView()?.sessionId === item.sessionId ? shell.getView() : null;
		const submitFeedbackView =
			item.mode === "feedback" && shell.getFeedbackView()?.sessionId === item.sessionId
				? shell.getFeedbackView()
				: null;
		if (!joining) {
			if (!isRetry && item.mode !== "feedback" && item.op === "submit" && item.sessionId === shell.getSelected()) {
				drafts.touch(item.sessionId, shell.getDraft());
			}
			drafts.flush(item.mode !== "feedback" && item.op === "submit" ? item.sessionId : undefined);
			shell.setPending(item);
		}
		inFlight.add(item.sessionId);
		shell.setBusy(inFlight.has(shell.getSelected() ?? ""));
		if (item.sessionId === shell.getSelected() && shell.getError() !== "") shell.setError("");
		shell.render();
		try {
			const callFn = item.mode === "feedback" ? shell.feedbackCall : shell.call;
			const answer = await callFn(`/sessions/${item.sessionId}/${item.op}`, {
				method: "POST",
				body: JSON.stringify(item.body),
				retry: isRetry,
			});
			const view = answer.view as (CompareView | FeedbackView) | undefined;
			const result = answer.result as Record<string, unknown> | undefined;
			const short = answer.viewTooLarge === true && answer.sessionId === item.sessionId;
			if (!hasReceipt(item, result) || (!short && view?.sessionId !== item.sessionId)) {
				throw Object.assign(new Error("The server answer did not confirm the save."), { code: "MALFORMED" });
			}
			clearPending(item, title);
			const alreadySubmitted = result!.outcome === "already-submitted";
			if (item.mode !== "feedback" && item.op === "submit") {
				const curView = shell.getView();
				const cmpView = short
					? curView?.sessionId === item.sessionId
						? curView
						: submitCompareView
					: (view as CompareView);
				const nested = result!.result as CompareResultLike | undefined;
				const savedResult = short ? nested : ((view as CompareView | undefined)?.result ?? nested);
				// Reconcile the exact words sent in the pending body (and any differing stored draft before removal).
				reconcileCompare(item.sessionId, draftFromSubmitBody(item.body), cmpView, savedResult ?? {}, "submit");
			} else if (item.mode === "feedback" && item.op === "respond") {
				const onScreen = !short && item.sessionId === shell.getSelected();
				if (onScreen && !shell.getFeedbackUi()) await shell.ensureFeedbackUi().catch(() => null);
				const curFb = shell.getFeedbackView();
				const labelView = short
					? curFb?.sessionId === item.sessionId
						? curFb
						: submitFeedbackView
					: (view as FeedbackView);
				const heldView = short ? null : (view as FeedbackView);
				if (alreadySubmitted) {
					const status = heldView?.status ?? (typeof result!.status === "string" ? result!.status : undefined);
					const currentNote = onScreen
						? (shell.getFeedbackUi()?.noteOf(item.sessionId) ?? drafts.readFeedbackNote(item.sessionId))
						: drafts.readFeedbackNote(item.sessionId);
					const { stripOk, noteAction } = reconcileFeedbackRespondBody(
						item.sessionId,
						item.body,
						heldView,
						labelView,
						status,
						currentNote,
						drafts.emit,
					);
					if (onScreen && (noteAction === "delivered" || noteAction === "strip")) {
						shell.getFeedbackUi()?.noteDelivered(item.sessionId, String(item.body?.note));
					}
					const pruneOk = drafts.pruneFeedbackDraft(item.sessionId, item.body, {
						keepNote: noteAction === "keep",
						heldView,
						labelView,
					});
					if (!stripOk || !pruneOk) reportStorage(drafts.retryUnsent());
				} else if (result!.outcome === "submitted") {
					if (onScreen) {
						if (item.body?.note) shell.getFeedbackUi()?.noteDelivered(item.sessionId, String(item.body.note));
					} else if (
						!drafts.pruneFeedbackDraft(item.sessionId, item.body, {
							heldView,
							labelView,
							accepted: true,
						})
					) {
						reportStorage(drafts.retryUnsent());
					}
				}
			}
			if (!shell.isClosed()) {
				const alreadyMsg = short
					? "This session was already submitted. The first result is kept. The session is too large to show here."
					: "This session was already submitted. The first result is kept.";
				if (item.sessionId === shell.getSelected()) {
					if (short) {
						shell.setView(null);
						shell.setFeedbackView(null);
						shell.getFeedbackUi()?.clear();
						shell.setLoaded("");
						tooLargeSession = item.sessionId;
						setDrawnView(null, null);
					} else if (view !== undefined) {
						tooLargeSession = null;
						setViewState(item.mode === "feedback", view);
					}
				}
				if (action !== null) {
					resultHost.finish(
						action,
						title,
						alreadySubmitted
							? { kind: "failed", message: alreadyMsg, canRetry: false }
							: { kind: "sent", note: short ? "The session is too large to show here." : "" },
					);
				}
			}
		} catch (caught) {
			const failure = caught as Error & { readonly code?: string };
			const code = failure.code ?? "";
			const notSaved = shell.notSaved.has(code);
			if (notSaved) {
				clearPending(item, title);
				if (item.mode !== "feedback" && item.op === "submit") {
					const stored = drafts.readStoredCompare(item.sessionId);
					const labelView = submitCompareView ?? { sessionId: item.sessionId, title: title || item.sessionId };
					if (item.sessionId === shell.getSelected()) {
						const formDraft = shell.getDraft();
						if (stored !== null) reconcileAgainstDraft(item.sessionId, stored, formDraft, labelView);
						reconcileAgainstDraft(item.sessionId, draftFromSubmitBody(item.body), formDraft, labelView);
						drafts.saveCompare(item.sessionId, formDraft);
					} else if (stored === null) {
						drafts.saveCompare(item.sessionId, draftFromSubmitBody(item.body));
					} else {
						reconcileAgainstDraft(item.sessionId, draftFromSubmitBody(item.body), stored, labelView);
					}
				} else if (item.mode === "feedback" && item.op === "respond" && typeof item.body?.sessionId !== "string") {
					const labelView = submitFeedbackView ?? { sessionId: item.sessionId, title: title || item.sessionId };
					const saved =
						item.sessionId === shell.getSelected() && shell.getFeedbackUi()?.saveDraft(item.sessionId) === true;
					if (!drafts.rescueFeedbackRefusal(item.body, labelView, saved ? "on" : "off")) {
						reportStorage(drafts.retryUnsent());
					}
				}
			}
			if (!shell.isClosed()) {
				if (!notSaved && joining) shell.setPending(item);
				if (code === "STALE_ROUND" && item.sessionId === shell.getSelected()) shell.setLoaded("");
				if (action !== null) {
					resultHost.finish(
						action,
						title,
						notSaved
							? {
									kind: "failed",
									message: failure.message,
									canRetry: code !== "STALE_ROUND" && code !== "ACTION_CONFLICT",
								}
							: { kind: "unconfirmed", message: failure.message },
					);
				}
			}
		} finally {
			inFlight.delete(item.sessionId);
			shell.setBusy(inFlight.has(shell.getSelected() ?? ""));
			if (!shell.isClosed()) {
				await shell.load();
				reportStorage(true);
			}
		}
	};

	const joinPending = () => {
		for (const meta of resultHost.pendingPosts()) {
			if (inFlight.has(meta.request.sessionId)) continue;
			void send(pendingItemFromAction(meta.request), { isRetry: meta.isRetry, title: meta.title, joining: true });
		}
	};

	const openKnownRow = async (row: RowLike) => {
		if (shell.isClosed() || shell.getBusy()) return;
		const generation = shell.nextGeneration();
		const stale = () =>
			shell.isClosed() || shell.getBusy() || generation !== shell.getGeneration() || shell.getSelected() !== row.ref;
		if (row.error) {
			shell.setRecord(row);
			shell.render();
			return;
		}
		try {
			const isFb = shell.isFeedback(row);
			if (shell.isCompare(row) || isFb) {
				const [reply] = await Promise.all([
					(isFb ? shell.feedbackCall : shell.call)(`/sessions/${row.sessionId}`),
					isFb ? shell.ensureFeedbackUi() : Promise.resolve(null),
				]);
				const fresh = reply.view as (CompareView | FeedbackView) | undefined;
				if (stale() || fresh?.sessionId !== row.sessionId) return;
				if (isFb) applyFeedback(row.sessionId, fresh as FeedbackView);
				else applyCompare(row.sessionId, fresh as CompareView);
			}
			if (!shell.getPending() && shell.getError().startsWith("Could not read")) shell.setError("");
			shell.render();
		} catch {
			if (!stale()) void shell.load();
		}
	};

	const loadLists = async (archiveView: boolean, selected: string | null, stale: () => boolean) => {
		const [answer, prefetched] = archiveView
			? await Promise.all([shell.call("/history"), shell.call("/archive").catch(() => null)])
			: [await shell.call("/history"), null];
		if (stale()) return null;
		const sessions = answer.rows as RowLike[];
		let stored: RowLike[] | null = prefetched === null ? null : (prefetched.rows as RowLike[]);
		if (stored === null && (archiveView || (selected !== null && !sessions.some((item) => item.ref === selected)))) {
			stored = (await shell.call("/archive")).rows as RowLike[];
			if (stale()) return null;
		}
		return { sessions, readOnlyPage: answer.readOnly === true, stored };
	};

	return {
		isInFlight: (sessionId: string | null) => sessionId !== null && inFlight.has(sessionId),
		isTooLarge: (sessionId: string) => sessionId === tooLargeSession,
		onSelect,
		alertText,
		reportStorage,
		send,
		joinPending,
		openKnownRow,
		markSeen,
		applyCompare,
		applyFeedback,
		loadLists,
	};
}
