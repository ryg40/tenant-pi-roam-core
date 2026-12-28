// Toast stack state, internal reload slots, failure displacement, waiting expiry, and monotonic clock for `tenant.toasts`.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import { toastsPlugin } from "./plugin.ts";
import type { Toast, ToastKind } from "./slot.ts";

/** One toast held in the visible stack or waiting queue, carrying remaining display and waiting timers. */
export type StackToast = {
	readonly toast: Toast;
	readonly remainingMs: number | null;
	/** Remaining wait time in milliseconds while in `waiting` (`null` for failures and shown toasts). */
	readonly waitMs: number | null;
	/** Urgency-prefixed text already announced to screen readers, or `undefined` if unspoken. */
	readonly spoken: string | undefined;
	readonly entered: boolean;
	readonly exiting: boolean;
	readonly exitY: number;
};

/** Presenter stack and waiting queue kept in `tenant.toasts.stack` across plugin reloads. */
export type ToastStackState = {
	readonly shown: readonly StackToast[];
	readonly waiting: readonly StackToast[];
	/** Monotonic `performance.now()` when active timers last started; `null` while paused. */
	readonly runningSince: number | null;
};

const DURATION_MS: { readonly [K in ToastKind]: number | null } = { new: 12_000, done: 6_000, failed: null };
const EMPTY_STACK: ToastStackState = { shown: [], waiting: [], runningSince: null };
const VISIBLE_MAX = 3;
const CLOSED_MAX = 500;
const WAITING_MAX_MS = 60_000;

/** Last 500 closed ids in this tab, kept in an internal page slot across plugin reloads. */
export const ClosedToastIds = plugin(toastsPlugin.name).pageSlot<readonly string[]>("closed", { initial: [] });

// New slot name "stack" (was "runtime") because this unstored slot's shape changed (apps/roam/docs/page.md).
/** Active stack state kept in an internal page slot across plugin reloads. */
export const ToastStack = plugin(toastsPlugin.name).pageSlot<ToastStackState>("stack", { initial: EMPTY_STACK });

/** Restores active toasts and remaining timers from `ToastStack` after a plugin apply. */
export function restoreStack(
	saved: ToastStackState,
	items: readonly Toast[],
	closed: ReadonlySet<string>,
	now: number,
): ToastStackState {
	if (saved.shown.length === 0 && saved.waiting.length === 0) return EMPTY_STACK;
	const valid = new Set(items.filter((one) => one.id !== "" && !closed.has(one.id)).map((one) => one.id));
	const flushed = pauseClock(saved, now);
	// Restored toasts were already on screen before the apply, so start open without replaying enter motion.
	const shown = flushed.shown
		.filter((e) => !e.exiting && valid.has(e.toast.id))
		.map((e) => (e.entered ? e : { ...e, entered: true }));
	const waiting = flushed.waiting.filter((e) => valid.has(e.toast.id));
	return shown.length === 0 && waiting.length === 0 ? EMPTY_STACK : { shown, waiting, runningSince: null };
}

/** Subtracts elapsed monotonic time from active shown and waiting timers and advances `runningSince` to `now`. */
export function flushClock(state: ToastStackState, now: number): ToastStackState {
	if (state.runningSince === null) return state;
	const elapsed = Math.max(0, now - state.runningSince);
	if (elapsed === 0) return state.runningSince === now ? state : { ...state, runningSince: now };
	return {
		shown: state.shown.map((e) =>
			e.exiting || e.remainingMs === null ? e : { ...e, remainingMs: Math.max(0, e.remainingMs - elapsed) },
		),
		waiting: state.waiting.map((e) => (e.waitMs === null ? e : { ...e, waitMs: Math.max(0, e.waitMs - elapsed) })),
		runningSince: now,
	};
}

/** Flushes elapsed monotonic time and marks timers paused (`runningSince: null`). */
export function pauseClock(state: ToastStackState, now: number): ToastStackState {
	return state.runningSince === null ? state : { ...flushClock(state, now), runningSince: null };
}

/** Whole milliseconds until the next active shown or waiting timer expires, or `null` when none are timed. */
export function nextDelayMs(state: ToastStackState): number | null {
	const times = [
		...state.shown.filter((e) => !e.exiting && e.remainingMs !== null).map((e) => e.remainingMs!),
		...state.waiting.filter((e) => e.waitMs !== null).map((e) => e.waitMs!),
	];
	return times.length === 0 ? null : Math.ceil(Math.max(0, Math.min(...times)));
}

/** Appends unique non-empty ids to the closed ring, keeping at most the last 500. */
export function appendClosedIds(existing: readonly string[], added: readonly string[]): readonly string[] {
	const next = [...new Set([...existing, ...added.filter(Boolean)])];
	return next.length === existing.length ? existing : next.slice(-CLOSED_MAX);
}

/** Reconciles `ToastItems` against the live stack: arrivals, updates, closes, waiting expiry, and failure displacement. */
export function reconcileToasts(
	state: ToastStackState,
	items: readonly Toast[],
	closed: ReadonlySet<string>,
	offsets: ReadonlyMap<string, number>,
	protectedIds: ReadonlySet<string>,
) {
	const incoming = new Map<string, Toast>();
	let prune = false;
	for (const item of items) {
		if (item.id === "" || closed.has(item.id)) prune = true;
		else {
			if (incoming.has(item.id)) prune = true;
			incoming.set(item.id, item);
		}
	}

	let changed = false;
	const wasShown = new Set<string>();
	const nextShown = state.shown.map((entry) => {
		if (entry.exiting) return entry;
		wasShown.add(entry.toast.id);
		const fresh = incoming.get(entry.toast.id);
		incoming.delete(entry.toast.id);
		if (fresh === undefined) {
			changed = true;
			return markExiting(entry, offsets);
		}
		if (sameToast(entry.toast, fresh)) return entry;
		changed = true;
		const spoken = entry.toast.kind === "failed" && fresh.kind !== "failed" ? undefined : entry.spoken;
		return { ...entry, toast: fresh, remainingMs: DURATION_MS[fresh.kind], spoken };
	});

	const arrivals: [Toast, string | undefined][] = [];
	const nextWaiting: StackToast[] = [];
	const expiredWaiting: string[] = [];
	// Every waiting id is consumed from `incoming` before branching so no waiting id is seen twice in one pass.
	for (const queued of state.waiting) {
		const fresh = incoming.get(queued.toast.id);
		incoming.delete(queued.toast.id);
		if (fresh === undefined) changed = true;
		else if (fresh.kind === "failed" && queued.toast.kind !== "failed") {
			changed = true;
			arrivals.push([fresh, queued.spoken]);
		} else if (fresh.kind !== "failed" && queued.waitMs !== null && queued.waitMs <= 0) {
			changed = prune = true;
			expiredWaiting.push(queued.toast.id);
		} else if (sameToast(queued.toast, fresh)) nextWaiting.push(queued);
		else {
			changed = true;
			const waitMs = fresh.kind === "failed" ? null : (queued.waitMs ?? WAITING_MAX_MS);
			const spoken = queued.toast.kind === "failed" && fresh.kind !== "failed" ? undefined : queued.spoken;
			nextWaiting.push({ ...queued, toast: fresh, remainingMs: DURATION_MS[fresh.kind], waitMs, spoken });
		}
	}

	for (const toast of incoming.values()) {
		changed = true;
		arrivals.push([toast, undefined]);
	}

	if (promoteWaiting(nextShown, nextWaiting)) changed = true;
	for (const [toast, spoken] of arrivals)
		admitArrival(toast, spoken, nextShown, nextWaiting, wasShown, offsets, protectedIds);
	return { state: changed ? { ...state, shown: nextShown, waiting: nextWaiting } : state, expiredWaiting, prune };
}

/** Marks all currently entering toasts as entered so their CSS transition moves to the resting position. */
export function markEntered(state: ToastStackState): ToastStackState {
	if (!state.shown.some((e) => !e.entered && !e.exiting)) return state;
	return { ...state, shown: state.shown.map((e) => (e.entered || e.exiting ? e : { ...e, entered: true })) };
}

/** Removes an exited toast once its exit transition finishes, resetting to `EMPTY_STACK` when nothing remains. */
export function removeExited(state: ToastStackState, id: string): ToastStackState {
	const next = state.shown.filter((e) => !(e.exiting && e.toast.id === id));
	if (next.length === state.shown.length) return state;
	return next.length === 0 && state.waiting.length === 0 ? EMPTY_STACK : { ...state, shown: next };
}

function queuedEntry(toast: Toast, remainingMs: number | null, spoken: string | undefined): StackToast {
	const waitMs = toast.kind === "failed" ? null : WAITING_MAX_MS;
	return { toast, remainingMs, waitMs, spoken, entered: false, exiting: false, exitY: 0 };
}

function markExiting(entry: StackToast, offsets: ReadonlyMap<string, number>): StackToast {
	return { ...entry, exiting: true, exitY: offsets.get(entry.toast.id) ?? 0 };
}

function sameToast(a: Toast, b: Toast): boolean {
	return (
		a === b ||
		(a.id === b.id &&
			a.title === b.title &&
			a.body === b.body &&
			a.kind === b.kind &&
			a.tag === b.tag &&
			a.source.name === b.source.name &&
			a.source.icon === b.source.icon &&
			a.link?.path === b.link?.path &&
			a.link?.label === b.link?.label)
	);
}

function pushTop(shown: StackToast[], toast: Toast, remainingMs: number | null, spoken: string | undefined): void {
	const idx = shown.findIndex((e) => e.exiting && e.toast.id === toast.id);
	if (idx !== -1) shown.splice(idx, 1);
	shown.unshift({ toast, remainingMs, waitMs: null, spoken, entered: idx !== -1, exiting: false, exitY: 0 });
}

function promoteWaiting(shown: StackToast[], waiting: StackToast[]): boolean {
	let active = shown.filter((e) => !e.exiting).length;
	let promoted = false;
	while (active < VISIBLE_MAX && waiting.length > 0) {
		const failedIndex = waiting.findIndex((e) => e.toast.kind === "failed");
		const [chosen] = waiting.splice(failedIndex === -1 ? 0 : failedIndex, 1);
		pushTop(shown, chosen.toast, chosen.remainingMs, chosen.spoken);
		active += 1;
		promoted = true;
	}
	return promoted;
}

function admitArrival(
	toast: Toast,
	spoken: string | undefined,
	shown: StackToast[],
	waiting: StackToast[],
	wasShown: ReadonlySet<string>,
	offsets: ReadonlyMap<string, number>,
	protectedIds: ReadonlySet<string>,
): void {
	if (shown.filter((e) => !e.exiting).length < VISIBLE_MAX) {
		pushTop(shown, toast, DURATION_MS[toast.kind], spoken);
		return;
	}
	if (toast.kind !== "failed") {
		waiting.push(queuedEntry(toast, DURATION_MS[toast.kind], spoken));
		return;
	}
	// Never displace a toast under pointer, focus, or swipe; pick oldest eligible non-failure, else oldest failure.
	const eligible = (e: StackToast) => !e.exiting && !protectedIds.has(e.toast.id);
	let victimIndex = shown.findLastIndex((e) => eligible(e) && e.toast.kind !== "failed");
	if (victimIndex === -1) victimIndex = shown.findLastIndex(eligible);
	if (victimIndex === -1) {
		waiting.unshift(queuedEntry(toast, null, spoken));
		return;
	}
	const victim = shown[victimIndex];
	if (wasShown.has(victim.toast.id)) shown[victimIndex] = markExiting(victim, offsets);
	else shown.splice(victimIndex, 1);
	waiting.unshift(queuedEntry(victim.toast, victim.remainingMs, victim.spoken));
	pushTop(shown, toast, null, spoken);
}
