// Unsent-word reconciliation for Walkr Compare, Feedback items, Feedback batch notes, and Splice drafts.
// Compares each draft or sent request body after Walkr's own cleanup (trimmed strings, "No option fits" /
// CUSTOM_PICK -> null, nextRound suggestion) and emits only parts Walkr does not hold. Round-moved or answered
// Feedback/Splice drafts always leave the live form even when storage is full; callers retry the strip after freeing
// draft storage.

import type { UnsentEntry, UnsentPart } from "./types.ts";

/** Sentinel for Walkr Feedback's "Custom / another direction" choice; `build.mjs` asserts `feedback.js` matches. */
export const CUSTOM_PICK = "__custom__";

/** Walkr Compare's `FEEDBACK_ROUND`: asks for a next round from the owner's comments and note. */
export const FEEDBACK_ROUND = "@feedback";

/** Emits one unsent entry to the strip; returns `true` if browser storage persisted it. */
export type UnsentEmitter = (entry: UnsentEntry) => boolean;

export type PickrMarkLike = {
	readonly optionId?: string;
	readonly component: string;
	readonly path: string;
	readonly comment: string;
	readonly text?: string;
};

export type CompareDraftData = {
	readonly pick: string | null;
	readonly none: boolean;
	/** Chosen suggestion `roundId`, `FEEDBACK_ROUND` (from a Next round submit body), or `""` for none/default. */
	readonly next: string;
	readonly chose: boolean;
	readonly note: string;
	readonly comments: Readonly<Record<string, string>>;
	readonly pickr: readonly PickrMarkLike[];
};

type OptionRef = { readonly optionId: string; readonly label: string };
type NextRoundRef = { readonly roundId: string; readonly label: string };
type ResponseLike = {
	readonly pick?: string | null;
	readonly comment?: string | null;
	readonly pickr?: readonly PickrMarkLike[];
};
export type CompareResultLike = {
	readonly pick?: string | null;
	readonly note?: string | null;
	readonly nextRound?: string | null;
	readonly comments?: Readonly<Record<string, string>>;
	readonly pickr?: readonly PickrMarkLike[];
};
export type CompareViewLike = {
	readonly sessionId?: string;
	readonly title?: string;
	readonly options?: readonly OptionRef[];
	readonly nextRounds?: readonly NextRoundRef[];
};
export type FeedbackDraftItemLike = {
	readonly pick?: string | null;
	readonly comment?: string;
	readonly round?: number;
	readonly pickr?: readonly PickrMarkLike[];
};
type RoundFields = {
	readonly title?: string;
	readonly options?: readonly OptionRef[];
	readonly response?: ResponseLike | null;
};
export type FeedbackRoundLike = RoundFields & { readonly round: number };
export type FeedbackItemLike = RoundFields & {
	readonly itemId: string;
	readonly rounds?: readonly FeedbackRoundLike[];
};
export type FeedbackViewLike = {
	readonly sessionId: string;
	readonly title?: string;
	readonly status?: string;
	readonly outcome?: unknown;
	readonly note?: string | null;
	readonly items?: readonly FeedbackItemLike[];
	readonly relay?: {
		readonly requests?: readonly {
			readonly actionId?: string;
			readonly proof?: { readonly itemId: string; readonly round: number };
			readonly comment?: string | null;
			readonly pickr?: readonly PickrMarkLike[];
		}[];
	};
};
export type SpliceDraftLike = {
	readonly comment?: string;
	readonly pickr?: readonly PickrMarkLike[];
	readonly sent?: string | null;
};

const labelOf = (options: readonly OptionRef[] | undefined, id: string) =>
	options?.find((opt) => opt.optionId === id)?.label ?? id;

const parseSpliceId = (id: string) => {
	const slash = id.lastIndexOf("/");
	return slash < 0 ? { itemId: id, round: 1 } : { itemId: id.slice(0, slash), round: Number(id.slice(slash + 1)) };
};

const roundOf = (item: FeedbackItemLike) => (item.rounds?.length ?? 0) + 1;

/** Resolves title, options, and saved response from the exact round of the words (never a newer round's options). */
function feedbackRoundOf(item: FeedbackItemLike | undefined, fallbackId: string, round: number) {
	if (item === undefined) return { title: fallbackId, options: undefined, response: null as ResponseLike | null };
	if (round === roundOf(item)) {
		return { title: item.title ?? item.itemId, options: item.options, response: item.response ?? null };
	}
	const past = item.rounds?.find((entry) => entry.round === round);
	return {
		title: past?.title ?? item.title ?? item.itemId,
		options: past?.options,
		response: past?.response ?? null,
	};
}

const sameMark = (a: PickrMarkLike, b: PickrMarkLike) =>
	(a.optionId ?? undefined) === (b.optionId ?? undefined) &&
	a.path === b.path &&
	a.component === b.component &&
	a.comment.trim() === b.comment.trim();

function pushUnheldMarks(
	parts: UnsentPart[],
	draftMarks: readonly PickrMarkLike[] | undefined,
	heldMarks: readonly PickrMarkLike[] | undefined,
	markLabel: (mark: PickrMarkLike) => string,
): void {
	const held = heldMarks ?? [];
	for (const mark of draftMarks ?? []) {
		const text = mark.comment.trim();
		if (text !== "" && !held.some((item) => sameMark(mark, item))) parts.push({ label: markLabel(mark), text });
	}
}

/** Reads validated `comments` map and `pickr` marks from untrusted draft JSON or a sent submit body. */
export function readCommentsAndMarks(rec: Readonly<Record<string, unknown>>): {
	readonly comments: Record<string, string>;
	readonly pickr: PickrMarkLike[];
} {
	const comments: Record<string, string> = {};
	if (typeof rec.comments === "object" && rec.comments !== null) {
		for (const [k, v] of Object.entries(rec.comments as Record<string, unknown>)) {
			if (typeof v === "string") comments[k] = v;
		}
	}
	const pickr: PickrMarkLike[] = [];
	if (Array.isArray(rec.pickr)) {
		for (const entry of rec.pickr) {
			if (typeof entry !== "object" || entry === null) continue;
			const m = entry as Record<string, unknown>;
			if (typeof m.component !== "string" || typeof m.path !== "string" || typeof m.comment !== "string") continue;
			pickr.push({
				...(typeof m.optionId === "string" ? { optionId: m.optionId } : {}),
				component: m.component,
				path: m.path,
				comment: m.comment,
				...(typeof m.text === "string" ? { text: m.text } : {}),
			});
		}
	}
	return { comments, pickr };
}

/** Reconstructs the Compare draft represented by a sent `submit` request body (distinguishing Submit from Next round). */
export function draftFromSubmitBody(body: Readonly<Record<string, unknown>> | undefined): CompareDraftData {
	const rec = body ?? {};
	const { comments, pickr } = readCommentsAndMarks(rec);
	const pick = typeof rec.pick === "string" ? rec.pick : null;
	const none = rec.pick === null;
	return {
		pick,
		none,
		// Submit (done) omits `nextRound` -> ""; Next round sends FEEDBACK_ROUND or a suggestion roundId.
		next: typeof rec.nextRound === "string" ? rec.nextRound : "",
		chose: pick !== null || none,
		note: typeof rec.note === "string" ? rec.note : "",
		comments,
		pickr,
	};
}

/** True when two Compare drafts match in every field a normal Submit sends (ignoring `next` and `chose`). */
export function sameCompareSubmitWords(a: CompareDraftData, b: CompareDraftData): boolean {
	if (a.pick !== b.pick || a.none !== b.none || a.note.trim() !== b.note.trim()) return false;
	const ca = Object.entries(a.comments).filter(([, v]) => v.trim() !== "");
	if (ca.length !== Object.values(b.comments).filter((v) => v.trim() !== "").length) return false;
	for (const [k, v] of ca) if (v.trim() !== (b.comments[k] ?? "").trim()) return false;
	return a.pickr.length === b.pickr.length && a.pickr.every((m, i) => sameMark(m, b.pickr[i]!));
}

/** True when Walkr's delivered batch note matches the current note after trimming. */
export function noteMatches(currentNote: string | null | undefined, sentNote: string | null | undefined): boolean {
	return (currentNote ?? "").trim() === (sentNote ?? "").trim();
}

/** Reconciles a Compare draft or sent submit body against Walkr's saved result. Returns `false` if strip save failed. */
export function reconcileCompareDraft(
	sessionId: string,
	draft: CompareDraftData,
	view: CompareViewLike | null,
	result: CompareResultLike,
	emit: UnsentEmitter,
): boolean {
	const parts: UnsentPart[] = [];
	const options = view?.options;
	if (draft.pick !== null || draft.none) {
		const cleaned = draft.none ? null : draft.pick;
		if (cleaned !== (result.pick ?? null)) {
			parts.push({ label: "Pick", text: cleaned === null ? "No option fits" : labelOf(options, cleaned) });
		}
	}
	if (draft.next !== "" && draft.next !== (result.nextRound ?? "")) {
		const text =
			draft.next === FEEDBACK_ROUND
				? "From my comments and note"
				: (view?.nextRounds?.find((item) => item.roundId === draft.next)?.label ?? draft.next);
		parts.push({ label: "Next round", text });
	}
	for (const [id, text] of Object.entries(draft.comments)) {
		const trimmed = text.trim();
		if (trimmed !== "" && trimmed !== (result.comments?.[id] ?? "").trim()) {
			parts.push({ label: `Comment on ${labelOf(options, id)}`, text: trimmed });
		}
	}
	pushUnheldMarks(
		parts,
		draft.pickr,
		result.pickr,
		(m) => `Mark on ${m.optionId ? `${labelOf(options, m.optionId)} / ${m.component}` : m.component}`,
	);
	const note = draft.note.trim();
	if (note !== "" && note !== (result.note ?? "").trim()) parts.push({ label: "Note", text: note });
	if (parts.length === 0) return true;
	return emit({ sessionId, title: view?.title ?? sessionId, parts });
}

/** Reconciles one Feedback item draft against Walkr's saved response for its round. Returns `false` on strip failure. */
export function reconcileFeedbackItem(
	draft: FeedbackDraftItemLike,
	item: FeedbackItemLike,
	round: number,
	heldResponse: ResponseLike | null | undefined,
	view: FeedbackViewLike,
	emit: UnsentEmitter,
): boolean {
	const parts: UnsentPart[] = [];
	const roundInfo = feedbackRoundOf(item, item.itemId, round);
	const prefix = `${roundInfo.title} · r${round}`;
	if (draft.pick !== undefined && draft.pick !== null) {
		const cleaned = draft.pick === CUSTOM_PICK ? null : draft.pick;
		if (cleaned !== (heldResponse?.pick ?? null)) {
			parts.push({
				label: `${prefix} · Pick`,
				text: cleaned === null ? "Custom / another direction" : labelOf(roundInfo.options, cleaned),
			});
		}
	}
	const comment = (draft.comment ?? "").trim();
	if (comment !== "" && comment !== (heldResponse?.comment ?? "").trim()) {
		parts.push({ label: `${prefix} · Comment`, text: comment });
	}
	pushUnheldMarks(
		parts,
		draft.pickr,
		heldResponse?.pickr,
		(m) =>
			`${prefix} · Mark on ${m.optionId ? `${labelOf(roundInfo.options, m.optionId)} / ${m.component}` : m.component}`,
	);
	if (parts.length === 0) return true;
	return emit({ sessionId: view.sessionId, title: view.title ?? view.sessionId, parts });
}

/** What happens to a sent Feedback batch note after an `already-submitted` answer. */
export type BatchNoteAction = "none" | "delivered" | "keep" | "strip";

function noteHeld(note: string, heldNote: string | null | undefined): boolean {
	const trimmed = note.trim();
	// Walkr appends each batch note below earlier ones separated by blank lines (`feedback-store.js`).
	return trimmed === "" || `\n\n${heldNote ?? ""}\n\n`.includes(`\n\n${trimmed}\n\n`);
}

/** Reconciles a Feedback session batch note against Walkr's saved session note. Returns `false` on strip failure. */
export function reconcileFeedbackNote(
	note: string,
	heldNote: string | null | undefined,
	view: FeedbackViewLike,
	emit: UnsentEmitter,
): boolean {
	if (noteHeld(note, heldNote)) return true;
	return emit({
		sessionId: view.sessionId,
		title: view.title ?? view.sessionId,
		parts: [{ label: "Note for all", text: note.trim() }],
	});
}

export type FeedbackResponseRef = {
	readonly itemId: string;
	readonly round: number;
	readonly raw: Readonly<Record<string, unknown>>;
};

function parseFeedbackItemDraft(raw: Readonly<Record<string, unknown>>): FeedbackDraftItemLike {
	return {
		pick: typeof raw.pick === "string" ? raw.pick : null,
		comment: typeof raw.comment === "string" ? raw.comment : "",
		...(Number.isInteger(raw.round) ? { round: raw.round as number } : {}),
		pickr: readCommentsAndMarks(raw).pickr,
	};
}

function draftFromFeedbackResponse(raw: Readonly<Record<string, unknown>>, round: number): FeedbackDraftItemLike {
	return {
		pick: typeof raw.pick === "string" ? raw.pick : raw.pick === null ? CUSTOM_PICK : undefined,
		comment: typeof raw.comment === "string" ? raw.comment : "",
		round,
		pickr: readCommentsAndMarks(raw).pickr,
	};
}

function sameFeedbackItem(a: FeedbackDraftItemLike, b: FeedbackDraftItemLike): boolean {
	if ((a.pick ?? null) !== (b.pick ?? null) || (a.comment ?? "").trim() !== (b.comment ?? "").trim()) return false;
	const ma = a.pickr ?? [];
	const mb = b.pickr ?? [];
	return ma.length === mb.length && ma.every((m, i) => sameMark(m, mb[i]!));
}

/** Extracts validated item drafts from untrusted Feedback draft storage JSON. */
export function parseFeedbackItems(doc: Readonly<Record<string, unknown>> | null) {
	const out: Record<string, FeedbackDraftItemLike> = {};
	if (doc?.items && typeof doc.items === "object") {
		for (const [id, raw] of Object.entries(doc.items as Record<string, unknown>))
			if (raw && typeof raw === "object") out[id] = parseFeedbackItemDraft(raw as Record<string, unknown>);
	}
	return out;
}

/** Builds a stored Feedback draft document from a refused `respond` body. */
export function feedbackDocFromRespondBody(body: Readonly<Record<string, unknown>> | undefined) {
	const items: Record<string, FeedbackDraftItemLike & { readonly includeBatch: boolean }> = {};
	for (const { itemId, round, raw } of readFeedbackResponses(body)) {
		const d = draftFromFeedbackResponse(raw, round);
		const pick = raw.decision === "another-round" && raw.pick === null ? null : (d.pick ?? null);
		items[itemId] = { pick, comment: d.comment ?? "", includeBatch: false, pickr: d.pickr ?? [], round };
	}
	return { items, note: typeof body?.note === "string" ? body.note : "" };
}

/** Extracts validated `(itemId, round, raw)` entries from a Feedback `respond` request body. */
export function readFeedbackResponses(body: Readonly<Record<string, unknown>> | undefined): FeedbackResponseRef[] {
	const out: FeedbackResponseRef[] = [];
	if (!Array.isArray(body?.responses)) return out;
	for (const entry of body.responses) {
		if (!entry || typeof entry !== "object") continue;
		const raw = entry as Record<string, unknown>;
		if (typeof raw.itemId !== "string") continue;
		out.push({ itemId: raw.itemId, round: typeof raw.round === "number" ? raw.round : 1, raw });
	}
	return out;
}

/**
 * Reconciles a sent Feedback `respond` body when another answer won first (including when the owner switched sessions
 * or a short confirmation omitted `answer.view`, in which case `heldView` is `null` and unheld words are preserved).
 * Also returns the one batch-note disposition (`delivered`, `keep`, `strip`, or `none`) for `compare-flow.ts`.
 */
export function reconcileFeedbackRespondBody(
	sessionId: string,
	body: Readonly<Record<string, unknown>> | undefined,
	heldView: FeedbackViewLike | null,
	labelView: FeedbackViewLike | null,
	status: string | undefined,
	currentNote: string | null,
	emit: UnsentEmitter,
): { readonly stripOk: boolean; readonly noteAction: BatchNoteAction } {
	const viewForLabels: FeedbackViewLike = heldView ?? labelView ?? { sessionId, title: sessionId };
	let stripOk = true;
	for (const { itemId, round, raw: r } of readFeedbackResponses(body)) {
		const item = viewForLabels.items?.find((it) => it.itemId === itemId) ?? { itemId };
		const heldItem = heldView?.items?.find((it) => it.itemId === itemId);
		const heldResp = heldItem === undefined ? null : feedbackRoundOf(heldItem, itemId, round).response;
		if (!reconcileFeedbackItem(draftFromFeedbackResponse(r, round), item, round, heldResp, viewForLabels, emit))
			stripOk = false;
	}
	const sentNote = typeof body?.note === "string" ? body.note.trim() : "";
	const noteAction: BatchNoteAction =
		sentNote === ""
			? "none"
			: noteHeld(sentNote, heldView?.note)
				? "delivered"
				: // Short confirmations (`heldView === null`) exceed the 12 MiB GET cap so the form cannot reopen to show a kept note.
					heldView === null || (status !== "open" && status !== "partial")
					? "strip"
					: currentNote !== null && noteMatches(currentNote, sentNote)
						? "keep"
						: "strip";
	if (noteAction === "strip" && !reconcileFeedbackNote(sentNote, heldView?.note ?? null, viewForLabels, emit)) {
		stripOk = false;
	}
	return { stripOk, noteAction };
}

/** Reconciles one stored Feedback item draft against Walkr's answer before `pruneFeedbackDraft` deletes it. */
export function reconcileStoredFeedbackItem(
	sessionId: string,
	rawStored: Readonly<Record<string, unknown>>,
	sentRef: FeedbackResponseRef,
	heldView: FeedbackViewLike | null,
	labelView: FeedbackViewLike | null,
	accepted: boolean,
	emit: UnsentEmitter,
): boolean {
	const storedItem = parseFeedbackItemDraft(rawStored);
	const sentItem = draftFromFeedbackResponse(sentRef.raw, sentRef.round);
	// For `already-submitted`, `reconcileFeedbackRespondBody` just reconciled `sentItem` against `heldView`.
	if (!accepted && sameFeedbackItem(storedItem, sentItem)) return true;
	const viewForLabels: FeedbackViewLike = heldView ?? labelView ?? { sessionId, title: sessionId };
	const labelItem = viewForLabels.items?.find((it) => it.itemId === sentRef.itemId) ?? { itemId: sentRef.itemId };
	let heldResp: ResponseLike | null;
	if (heldView !== null) {
		const heldItem = heldView.items?.find((it) => it.itemId === sentRef.itemId);
		heldResp = heldItem === undefined ? null : feedbackRoundOf(heldItem, sentRef.itemId, sentRef.round).response;
	} else if (accepted) {
		// Short accepted answer (`viewTooLarge`): Walkr saved `sentRef.raw` itself.
		heldResp = {
			pick: typeof sentRef.raw.pick === "string" ? sentRef.raw.pick : null,
			comment: typeof sentRef.raw.comment === "string" ? sentRef.raw.comment : "",
			pickr: sentItem.pickr,
		};
	} else {
		heldResp = null;
	}
	return reconcileFeedbackItem(storedItem, labelItem, sentRef.round, heldResp, viewForLabels, emit);
}

/** Reconciles one Splice draft (`<itemId>/<round>`) against Walkr's saved requests and round response. */
export function reconcileSpliceDraft(
	draftKeyId: string,
	draft: SpliceDraftLike,
	view: FeedbackViewLike,
	emit: UnsentEmitter,
): boolean {
	const { itemId, round } = parseSpliceId(draftKeyId);
	const item = view.items?.find((entry) => entry.itemId === itemId);
	const roundInfo = feedbackRoundOf(item, itemId, round);
	const roundResp = roundInfo.response;
	const reqs = (view.relay?.requests ?? []).filter((r) => r.proof?.itemId === itemId && r.proof?.round === round);
	const parts: UnsentPart[] = [];
	const prefix = `${roundInfo.title} · r${round}`;
	const comment = (draft.comment ?? "").trim();
	if (
		comment !== "" &&
		(roundResp?.comment ?? "").trim() !== comment &&
		!reqs.some((r) => (r.comment ?? "").trim() === comment)
	) {
		parts.push({ label: `${prefix} · Comment`, text: comment });
	}
	const heldMarks: PickrMarkLike[] = [...(roundResp?.pickr ?? []), ...reqs.flatMap((r) => r.pickr ?? [])];
	pushUnheldMarks(parts, draft.pickr, heldMarks, (m) => `${prefix} · Mark on ${m.component}`);
	if (parts.length === 0) return true;
	return emit({ sessionId: view.sessionId, title: view.title ?? view.sessionId, parts });
}

/** Reconciles a stored or refused Feedback draft document against the live form or store. */
export function reconcileStoredFeedbackDoc(
	doc: Readonly<Record<string, unknown>>,
	survivingDrafts: Readonly<Record<string, FeedbackDraftItemLike>>,
	batchNote: string,
	nextView: FeedbackViewLike,
	emit: UnsentEmitter,
	removed?: ReadonlyMap<string, FeedbackDraftItemLike>,
): boolean {
	let stripOk = true;
	for (const [itemId, storedItem] of Object.entries(parseFeedbackItems(doc))) {
		const item = nextView.items?.find((it) => it.itemId === itemId);
		const round = storedItem.round ?? (item ? roundOf(item) : 1);
		const settled =
			item !== undefined &&
			(Boolean(item.response) || (storedItem.round !== undefined && storedItem.round !== roundOf(item)));
		if (settled) {
			const prev = removed?.get(itemId);
			if (prev !== undefined && sameFeedbackItem(storedItem, prev)) continue;
			const held = feedbackRoundOf(item, itemId, round).response;
			if (!reconcileFeedbackItem(storedItem, item, round, held, nextView, emit)) stripOk = false;
		} else {
			const rawKept = survivingDrafts[itemId];
			const kept =
				rawKept !== undefined && (rawKept.round === undefined || rawKept.round === round) ? rawKept : undefined;
			// Empty string cannot match any optionId or null (CUSTOM_PICK), so an unpicked form never hides a stored pick.
			const heldLike: ResponseLike = kept
				? {
						pick: kept.pick === CUSTOM_PICK ? null : (kept.pick ?? ""),
						comment: kept.comment ?? "",
						pickr: kept.pickr ?? [],
					}
				: { pick: "", comment: "", pickr: [] };
			if (!reconcileFeedbackItem(storedItem, item ?? { itemId }, round, heldLike, nextView, emit)) stripOk = false;
		}
	}
	const storedNote = typeof doc.note === "string" ? doc.note : "";
	if (storedNote.trim() !== "" && !noteMatches(storedNote, batchNote)) {
		if (!reconcileFeedbackNote(storedNote, nextView.note, nextView, emit)) stripOk = false;
	}
	return stripOk;
}

/** Reconciles and always removes submitted or round-moved Feedback item drafts and batch note from the live form. */
export function clearSubmittedFeedback(
	drafts: Record<string, FeedbackDraftItemLike>,
	batchNote: string,
	nextView: FeedbackViewLike,
	itemRound: (item: FeedbackItemLike) => number,
	emit: UnsentEmitter,
	storedDoc?: Readonly<Record<string, unknown>> | null,
): { readonly changed: boolean; readonly clearNote: boolean; readonly stripFailed: boolean } {
	let changed = false;
	let stripFailed = false;
	const removed = new Map<string, FeedbackDraftItemLike>();
	for (const item of nextView.items ?? []) {
		const d = drafts[item.itemId];
		if (!d) continue;
		const round = d.round ?? itemRound(item);
		if (item.response || (d.round !== undefined && d.round !== itemRound(item))) {
			const held = feedbackRoundOf(item, item.itemId, round).response;
			if (!reconcileFeedbackItem(d, item, round, held, nextView, emit)) stripFailed = true;
			removed.set(item.itemId, d);
			// Always remove from the live form so round-1 words can never leak into round 2 or a batch submit.
			delete drafts[item.itemId];
			changed = true;
		}
	}
	let clearNote = false;
	if (nextView.status === "submitted" && batchNote.trim() !== "") {
		if (!reconcileFeedbackNote(batchNote, nextView.note, nextView, emit)) stripFailed = true;
		clearNote = true;
		changed = true;
	}
	if (changed && storedDoc && !reconcileStoredFeedbackDoc(storedDoc, drafts, batchNote, nextView, emit, removed)) {
		stripFailed = true;
	}
	return { changed, clearNote, stripFailed };
}

/** Reconciles and always removes confirmed, ended, or round-moved Splice drafts from the live map. */
export function reconcileSpliceMap(
	drafts: Map<string, SpliceDraftLike>,
	view: FeedbackViewLike,
	confirmed: ReadonlySet<string>,
	find: (id: string) => FeedbackItemLike | undefined,
	itemRound: (item: FeedbackItemLike) => number,
	emit: UnsentEmitter,
): { readonly changed: boolean; readonly stripFailed: boolean } {
	let changed = false;
	let stripFailed = false;
	for (const [id, d] of drafts) {
		if (d.sent && confirmed.has(d.sent)) {
			drafts.delete(id);
			changed = true;
			continue;
		}
		const { itemId, round } = parseSpliceId(id);
		const item = find(itemId);
		if (view.outcome || (item !== undefined && itemRound(item) !== round)) {
			if (!reconcileSpliceDraft(id, d, view, emit)) stripFailed = true;
			drafts.delete(id);
			changed = true;
		}
	}
	return { changed, stripFailed };
}
