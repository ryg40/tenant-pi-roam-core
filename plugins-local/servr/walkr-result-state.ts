// One pure state machine for Walkr's bottom-left result toast, kept outside the component in a Pi Roam page slot.
// Derives what shows from open failures/unconfirmed entries (one per session and action), the last pure success,
// and sends currently in flight.

import type { WalkrActionRequest, WalkrSendFinish, WalkrSendMeta } from "./walkr-ui/src/types.ts";

/** Auto-dismiss duration for pure "Answer sent" / "Request sent" confirmations; open failures stay. */
export const SENT_TOAST_MS = 6_000;

/** Default detail line when an unconfirmed pending request is restored from storage after a reload. */
const STORED_UNCONFIRMED_NOTE = "Retry the same request; do not start a new one.";

/** One open refusal or unconfirmed outcome kept until settled, retried, or closed. */
export type OpenWalkrFailure = {
	readonly id: number;
	readonly kind: "unconfirmed" | "failed";
	readonly request: WalkrActionRequest;
	readonly title: string;
	readonly message: string;
	readonly canRetry: boolean;
};

/** One confirmed send shown until auto-dismissed, closed, or replaced by a new send. */
export type WalkrSent = {
	readonly id: number;
	readonly kind: "sent";
	readonly request: WalkrActionRequest;
	readonly title: string;
	readonly note: string;
};

/** One finished send outcome that the toast can show. */
export type WalkrOutcome = WalkrSent | OpenWalkrFailure;

/** Result toast state kept per person in the `WalkrResult` page slot (plain `SlotValue` data only). */
export type WalkrResultState = {
	readonly seq: number;
	/** Open refusals and unconfirmed results, newest last. */
	readonly open: readonly OpenWalkrFailure[];
	/** Last pure confirmation, or `null` when none or when any open failure exists. */
	readonly sent: WalkrSent | null;
	/** Sends currently in flight (including host-tracked POSTs awaiting a remounted frame). */
	readonly running: readonly WalkrActionRequest[];
};

/** Initial idle result state. */
export const EMPTY_WALKR_RESULT: WalkrResultState = {
	seq: 0,
	open: [],
	sent: null,
	running: [],
};

/** Picks what the result box shows: an open failure of `selectedSession` first, else the newest open failure, else `sent`. */
export function shownWalkrOutcome(state: WalkrResultState, selectedSession: string | null): WalkrOutcome | null {
	if (state.open.length === 0) return state.sent;
	if (selectedSession !== null) {
		for (let i = state.open.length - 1; i >= 0; i--) {
			if (state.open[i]!.request.sessionId === selectedSession) return state.open[i]!;
		}
	}
	return state.open[state.open.length - 1]!;
}

/** Whether `req` settles or replaces an open failure `open` (same action, or same operation covering its targets). */
function settlesFailure(open: OpenWalkrFailure, req: WalkrActionRequest): boolean {
	if (open.request.sessionId !== req.sessionId) return false;
	if (open.request.actionId === req.actionId) return true;
	// A still-pending unconfirmed entry is keyed by actionId in storage and only clears when that action settles.
	if (open.kind === "unconfirmed") return false;
	if (open.request.op !== req.op) return false;
	if (open.request.targets.length === 0) return true;
	return open.request.targets.every((target) => req.targets.includes(target));
}

function sameAction(a: WalkrActionRequest, b: WalkrActionRequest): boolean {
	return a.sessionId === b.sessionId && a.actionId === b.actionId;
}

/** Starts or joins a send/retry: drops old `sent` and any open entry for the same action, keeping other failures. */
export function beginWalkrSend(state: WalkrResultState, meta: WalkrSendMeta): WalkrResultState {
	const { request } = meta;
	const running = state.running.filter((entry) => !sameAction(entry, request));
	const open = state.open.filter((entry) => !sameAction(entry.request, request));
	return { seq: state.seq, open, sent: null, running: [...running, request] };
}

/** Applies a finished send outcome to `state`. Unseen pure successes are dropped; open failures persist until settled or closed. */
export function finishWalkrSend(
	state: WalkrResultState,
	request: WalkrActionRequest,
	title: string,
	finished: WalkrSendFinish,
	visible: boolean,
): WalkrResultState {
	const running = state.running.filter((entry) => !sameAction(entry, request));
	const remaining = state.open.filter((entry) => !settlesFailure(entry, request));
	const nextId = state.seq + 1;
	if (finished.kind === "unconfirmed" || finished.kind === "failed") {
		const entry: OpenWalkrFailure = {
			id: nextId,
			kind: finished.kind,
			request,
			title,
			message: finished.kind === "unconfirmed" ? finished.message || STORED_UNCONFIRMED_NOTE : finished.message,
			canRetry: finished.kind === "unconfirmed" ? true : finished.canRetry,
		};
		return { seq: nextId, open: [...remaining, entry], sent: null, running };
	}
	return {
		seq: nextId,
		open: remaining,
		sent:
			visible && remaining.length === 0 ? { id: nextId, kind: "sent", request, title, note: finished.note } : null,
		running,
	};
}

/** Updates titles on open entries for `sessionId` and hydrates a stored `pending` request when it is not running. */
export function selectWalkrSession(
	state: WalkrResultState,
	sessionId: string | null,
	pending: WalkrActionRequest | null,
	title: string,
): WalkrResultState {
	if (sessionId === null) return state;
	let renamed = false;
	const open =
		title === ""
			? state.open
			: state.open.map((entry) => {
					if (entry.request.sessionId !== sessionId || entry.title === title) return entry;
					renamed = true;
					return { ...entry, title };
				});
	if (
		pending === null ||
		pending.sessionId !== sessionId ||
		state.running.some((entry) => sameAction(entry, pending)) ||
		open.some((entry) => sameAction(entry.request, pending))
	) {
		return renamed ? { ...state, open } : state;
	}
	const nextId = state.seq + 1;
	const hydrated: OpenWalkrFailure = {
		id: nextId,
		kind: "unconfirmed",
		request: pending,
		title,
		message: STORED_UNCONFIRMED_NOTE,
		canRetry: true,
	};
	return { seq: nextId, open: [...open, hydrated], sent: null, running: state.running };
}

/** Closes one outcome by `outcomeId`; refuses to close an unconfirmed entry while its session is open. */
export function dismissWalkrOutcome(
	state: WalkrResultState,
	outcomeId: number,
	selectedSession: string | null,
): WalkrResultState {
	if (state.sent?.id === outcomeId) return { ...state, sent: null };
	const target = state.open.find((entry) => entry.id === outcomeId);
	if (target === undefined) return state;
	if (target.kind === "unconfirmed" && target.request.sessionId === selectedSession) return state;
	return { ...state, open: state.open.filter((entry) => entry.id !== outcomeId) };
}

/** Runs when Walkr's view unmounts: drops pure successes, keeps open failures and in-flight host POSTs. */
export function leaveWalkrPage(state: WalkrResultState, keptActionIds: ReadonlySet<string>): WalkrResultState {
	const running = state.running.filter((entry) => keptActionIds.has(entry.actionId));
	if (state.sent === null && running.length === state.running.length) return state;
	return { ...state, sent: null, running };
}
