// Host-scoped state machine for Artifactr's list result toast, kept outside the component in `ListResult`.
// Holds at most one outcome per action (joining writes page by page) and what runs now.

import type { ChangeAction, StoredPage } from "./own.ts";

/** Refusal code for an interrupted replacement that only a shell command can repair (matches servr `list.ts`). */
export const REPAIR_CODE = "REPLACE_INTERRUPTED";
export const UNDO_TOAST_MS = 8_000;
export const DONE_TOAST_MS = 6_000;

export type ResultDone = { readonly item: StoredPage; readonly undoable: boolean };
export type ResultRefusal = { readonly item: StoredPage; readonly code: string };
export type WriteOutcome = {
	readonly action: ChangeAction;
	readonly targets: readonly StoredPage[];
	readonly success: readonly StoredPage[];
	readonly failed: readonly ResultRefusal[];
};
export type ResultOutcome = {
	readonly id: number;
	readonly action: ChangeAction;
	readonly done: readonly ResultDone[];
	readonly refused: readonly ResultRefusal[];
	readonly unconfirmed: readonly StoredPage[];
	readonly retryNote: string;
};
export type RunningAction =
	| { readonly id: number; readonly kind: "write" }
	| { readonly id: number; readonly kind: "retry-check"; readonly outcomeId: number };
export type ResultState = {
	readonly seq: number;
	readonly outcomes: readonly ResultOutcome[];
	readonly running: RunningAction | null;
};
export type FreshStore = {
	readonly page: (slug: string) => StoredPage | undefined;
	readonly unopened: readonly string[] | null;
};

export const EMPTY_RESULT: ResultState = { seq: 0, outcomes: [], running: null };

const PAST: Readonly<Record<ChangeAction, string>> = {
	archive: "archived",
	restore: "restored",
	delete: "deleted",
	seen: "marked as seen",
};
const RETRY_NOTE = "Some items changed or could not be verified. Check the list before a new action.";
const pages = (n: number) => (n === 1 ? "1 page" : `${n} pages`);
const verbPages = (a: ChangeAction, n: number, of = false) =>
	a === "seen" ? `mark ${pages(n)} as seen` : `${a}${of ? " of" : ""} ${pages(n)}`;
const slugSet = (items: readonly StoredPage[]) => new Set(items.map((item) => item.slug));
const sameTarget = (a: StoredPage, b: StoredPage | undefined): boolean =>
	b !== undefined &&
	b.slug === a.slug &&
	b.version === a.version &&
	b.moveId === a.moveId &&
	b.archived === a.archived &&
	(a.moveId !== "" || b.archivedAt === a.archivedAt);

/** Whether `outcome` has any open refusal or unconfirmed target. */
export const hasFailure = (o: ResultOutcome): boolean => o.refused.length > 0 || o.unconfirmed.length > 0;

/** The opposite action for Undo (`archive` <-> `restore`), or `null` for `delete` and `seen`. */
export const undoActionOf = (a: ChangeAction): "archive" | "restore" | null =>
	a === "archive" ? "restore" : a === "restore" ? "archive" : null;

/** Succeeded pages of `outcome` that our write moved and can therefore be reversed by Undo. */
export const undoableItems = (o: ResultOutcome): readonly StoredPage[] =>
	o.done.filter((entry) => entry.undoable).map((entry) => entry.item);

/** Whether `outcome` can offer Undo right now. */
export const canUndo = (o: ResultOutcome): boolean => o.done.some((entry) => entry.undoable);

/** Auto-dismiss duration for a pure success, or `null` when the outcome must stay open. */
export const resultDurationMs = (o: ResultOutcome): number | null =>
	hasFailure(o) ? null : canUndo(o) ? UNDO_TOAST_MS : DONE_TOAST_MS;

/** Retryable targets of `outcome`: unconfirmed items plus refusals other than `REPLACE_INTERRUPTED`. */
export const retryableItems = (o: ResultOutcome): readonly StoredPage[] => [
	...o.unconfirmed,
	...o.refused.filter(({ code }) => code !== REPAIR_CODE).map(({ item }) => item),
];

/** Plain-English summary line for one outcome, keeping refusals and unconfirmed answers apart. */
export function resultText({ action, done, refused, unconfirmed }: ResultOutcome): string {
	if (refused.length === 0 && unconfirmed.length === 0) return `${pages(done.length)} ${PAST[action]}`;
	const parts: string[] = [];
	if (done.length > 0) {
		const head = `${pages(done.length)} ${PAST[action]}`;
		parts.push(refused.length > 0 ? `${head}, ${refused.length} failed` : head);
	} else if (refused.length > 0) parts.push(`Could not ${verbPages(action, refused.length)}`);
	if (unconfirmed.length > 0) parts.push(`Not confirmed: ${verbPages(action, unconfirmed.length, true)}`);
	return parts.join("; ");
}

function upsert(outcomes: readonly ResultOutcome[], action: ChangeAction, next: ResultOutcome | null) {
	const index = outcomes.findIndex((o) => o.action === action);
	if (next === null) return index < 0 ? outcomes : outcomes.filter((_, i) => i !== index);
	return index < 0 ? [...outcomes, next] : outcomes.map((o, i) => (i === index ? next : o));
}

function dropReversed(
	outcomes: readonly ResultOutcome[],
	action: ChangeAction,
	reversed: readonly StoredPage[],
	unconfirmed: readonly StoredPage[] = [],
) {
	const reverse = undoActionOf(action);
	if (reverse === null || (reversed.length === 0 && unconfirmed.length === 0)) return outcomes;
	return outcomes.flatMap((o) => {
		if (o.action !== reverse) return [o];
		const done = o.done
			.filter((e) => !reversed.some((t) => sameTarget(e.item, t)))
			.map((e) => (e.undoable && unconfirmed.some((t) => sameTarget(e.item, t)) ? { ...e, undoable: false } : e));
		if (done.length === o.done.length && done.every((e, i) => e === o.done[i])) return [o];
		return hasFailure(o) || done.length > 0 ? [{ ...o, done }] : [];
	});
}

/** Starts a write run: drops pure successes, keeps open failures visible, and shows `Working…`. */
export function beginWrite(state: ResultState) {
	const runId = state.seq + 1;
	const outcomes = state.outcomes.filter(hasFailure);
	return { runId, state: { seq: runId, outcomes, running: { id: runId, kind: "write" as const } } };
}

/** Finishes a write run, joining its answer page by page into its action's outcome and removing reversed Undo pages. */
export function finishWrite(state: ResultState, runId: number, raw: WriteOutcome, visible: boolean): ResultState {
	const running = state.running?.id === runId ? null : state.running;
	const id = state.seq + 1;
	const ok = slugSet(raw.success);
	const touched = new Set([...ok, ...raw.failed.map(({ item }) => item.slug)]);
	const undoable = undoActionOf(raw.action) !== null;
	const newDone: readonly ResultDone[] = raw.success.map((item) => ({ item, undoable }));
	const newRefused = raw.failed.filter(({ code }) => code !== "UNKNOWN");
	const newUnconfirmed = raw.failed.filter(({ code }) => code === "UNKNOWN").map(({ item }) => item);
	const base = dropReversed(
		state.outcomes,
		raw.action,
		raw.targets.filter((target) => ok.has(target.slug)),
		newUnconfirmed,
	);
	const cur = base.find((o) => o.action === raw.action);
	const keepEntry = <T extends { readonly item: StoredPage }>(entry: T) => !touched.has(entry.item.slug);
	const prior = cur !== undefined && hasFailure(cur) ? cur : undefined;
	const priorRefused = prior?.refused.filter(keepEntry) ?? [];
	const priorUnconfirmed = prior?.unconfirmed.filter((item) => !touched.has(item.slug)) ?? [];
	const keepNote = priorUnconfirmed.length > 0 || priorRefused.some(({ code }) => code !== REPAIR_CODE);
	const merged: ResultOutcome = {
		id,
		action: raw.action,
		done: [...(prior?.done.filter(keepEntry) ?? []), ...newDone],
		refused: [...priorRefused, ...newRefused],
		unconfirmed: [...priorUnconfirmed, ...newUnconfirmed],
		retryNote: keepNote ? (prior?.retryNote ?? "") : "",
	};
	const kept = hasFailure(merged) || (visible && merged.done.length > 0) ? merged : null;
	return { seq: id, outcomes: upsert(base, raw.action, kept), running };
}

/** Starts Retry's fresh-read check: drops pure successes while keeping open failures visible. */
export function beginRetryCheck(state: ResultState, outcomeId: number) {
	const cur = state.outcomes.find((o) => o.id === outcomeId);
	if (cur === undefined || state.running !== null || retryableItems(cur).length === 0) return null;
	const runId = state.seq + 1;
	const outcomes = state.outcomes
		.filter(hasFailure)
		.map((o) => (o.id === outcomeId && o.retryNote ? { ...o, retryNote: "" } : o));
	return { runId, state: { seq: runId, outcomes, running: { id: runId, kind: "retry-check" as const, outcomeId } } };
}

/**
 * Finishes Retry's check. Only `UNKNOWN` targets can be confirmed by what the fresh list shows (never deletes, never
 * refusals). Unchanged pages are sent even when another page changed; changed pages stay open with the note, and
 * confirmed pages keep the fresh list's metadata as non-undoable so a later reverse action drops them from `done`.
 */
export function finishRetryCheck(state: ResultState, runId: number, fresh: FreshStore | null, visible: boolean) {
	if (state.running?.kind !== "retry-check" || state.running.id !== runId) return { state };
	const { outcomeId } = state.running;
	const cur = state.outcomes.find((o) => o.id === outcomeId);
	if (cur === undefined) return { state: { ...state, running: null } };
	if (fresh === null) {
		const outcomes = upsert(state.outcomes, cur.action, { ...cur, retryNote: RETRY_NOTE });
		return { state: { ...state, running: null, outcomes } };
	}
	const stillNew = fresh.unopened === null ? null : new Set(fresh.unopened);
	const isMove = cur.action === "archive" || cur.action === "restore";
	// A list omission never confirms a delete: only an explicit page in the list confirms a lost answer.
	const landedFor = (item: StoredPage, now: StoredPage | undefined): now is StoredPage =>
		now !== undefined &&
		(isMove
			? now.archived === (cur.action === "archive") &&
				now.version === item.version &&
				now.moveId !== "" &&
				now.moveId !== item.moveId
			: cur.action === "seen" && sameTarget(item, now) && stillNew !== null && !stillNew.has(item.slug));
	const readyFor = (item: StoredPage, now: StoredPage | undefined) =>
		sameTarget(item, now) && (cur.action !== "seen" || stillNew?.has(item.slug) === true);

	const landedBefore: StoredPage[] = [];
	const landedDone: ResultDone[] = [];
	const ready: StoredPage[] = [];
	let changed = false;
	for (const item of cur.unconfirmed) {
		const now = fresh.page(item.slug);
		if (landedFor(item, now)) {
			landedBefore.push(item);
			landedDone.push({ item: now, undoable: false });
		} else if (readyFor(item, now)) ready.push(item);
		else changed = true;
	}
	for (const { item, code } of cur.refused) {
		if (code === REPAIR_CODE) continue;
		if (readyFor(item, fresh.page(item.slug))) ready.push(item);
		else changed = true;
	}
	const landedSlugs = slugSet(landedBefore);
	const base = dropReversed(state.outcomes, cur.action, landedBefore);
	const note = changed ? RETRY_NOTE : "";
	const settled: ResultOutcome =
		landedDone.length > 0 || note !== ""
			? {
					...cur,
					id: state.seq + 1,
					done: landedDone.length > 0 ? [...cur.done, ...landedDone] : cur.done,
					unconfirmed:
						landedSlugs.size > 0 ? cur.unconfirmed.filter((i) => !landedSlugs.has(i.slug)) : cur.unconfirmed,
					retryNote: note,
				}
			: cur;
	const kept = ready.length > 0 || hasFailure(settled) || (visible && settled.done.length > 0) ? settled : null;
	const nextState = { seq: Math.max(state.seq, settled.id), running: null, outcomes: upsert(base, cur.action, kept) };
	return ready.length > 0 ? { state: nextState, resend: { action: cur.action, rows: ready } } : { state: nextState };
}

/** Closes all outcomes (or one outcome by `outcomeId` when its timer ends) and cancels any matching Retry check. */
export function dismissOutcome(state: ResultState, outcomeId?: number): ResultState {
	const outcomes = outcomeId === undefined ? [] : state.outcomes.filter((o) => o.id !== outcomeId);
	const cancel =
		state.running?.kind === "retry-check" && (outcomeId === undefined || state.running.outcomeId === outcomeId);
	const running = cancel ? null : state.running;
	return outcomes.length === state.outcomes.length && running === state.running
		? state
		: { ...state, outcomes, running };
}

/** Runs on list unmount: drops pure successes and Retry checks, keeping open failures and in-flight writes. */
export function leaveList(state: ResultState): ResultState {
	const outcomes = state.outcomes.filter(hasFailure);
	const running = state.running?.kind === "retry-check" ? null : state.running;
	return outcomes.length === state.outcomes.length && running === state.running
		? state
		: { ...state, outcomes, running };
}
