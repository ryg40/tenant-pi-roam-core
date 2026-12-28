// Single per-question delivery loop: one owner per `q`, oldest non-final row first, rev-checked writes, and bounded source calls.

import { type Context, type Ctx, type EpochMs, reportError } from "@earendil-works/pi-roam/v1";
import { type Action, type ConfirmedFact, decide, type Facts, type LookFact, type WaitReason } from "./decide.ts";
import type { Looked, Prepared, Sent, Source } from "./source.ts";
import type { DeskStore, KnownQuestion, StepOp, StoredPress } from "./store.ts";
import { type RefusedWhy, reconstructOriginalWords, type SourceQuestion, type Words } from "./wire.ts";

/** Clock abstraction used by delivery timers and deadlines. */
export type DeskClock = {
	now(): number;
	setTimeout(fn: () => void, ms: number): unknown;
	clearTimeout(id: unknown): void;
	setInterval(fn: () => void, ms: number): unknown;
	clearInterval(id: unknown): void;
};

/** Default wall-clock implementation backed by Node timers. */
export const SYSTEM_CLOCK: DeskClock = {
	now: () => Date.now(),
	setTimeout: (fn, ms) => setTimeout(fn, ms),
	clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
	setInterval: (fn, ms) => setInterval(fn, ms),
	clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
};

/** Default timing bounds matching desk-design/design.md and contract section 5. */
export const DEFAULT_TIMINGS = {
	idleStopMs: 15 * 60 * 1000,
	waitRetryMs: [2_000, 5_000, 10_000, 30_000] as readonly number[],
	waitLimitMs: 15 * 60 * 1000,
	sentSecondLookMs: 3_000,
	sentLookMaxMs: 60_000,
	sourceGuardMs: 250,
	reconnectRetryMs: [250, 500, 1_000, 2_000, 5_000] as readonly number[],
	memoryPruneMs: 60 * 1000,
};
export type ResolvedTimings = typeof DEFAULT_TIMINGS;
export type DeskTimings = Partial<ResolvedTimings>;

export type ReadHost = {
	readonly clock: DeskClock;
	readonly timings: ResolvedTimings;
	readonly stopSignal: AbortSignal;
	readonly liveCtx: () => Context | undefined;
};
export type LoopMem = {
	readonly receipt: ConfirmedFact | undefined;
	readonly sentLiveSince: number | undefined;
	readonly lastLook: LookFact | undefined;
	readonly sentLookRetryAt: number | undefined;
};
export type CallKind = "prepare" | "send" | "look";
export type CallClock = Record<CallKind, number>;

export type DeliveryHost = ReadHost & {
	readonly store: DeskStore;
	readonly sourceByName: (name: string) => Source | undefined;
	readonly runSignal: () => AbortSignal | undefined;
	readonly ensureRunning: () => void;
	readonly runScoped: <T>(signal: AbortSignal, fn: (ctx: Ctx) => Promise<T>) => Promise<T>;
	readonly buildFacts: (row: StoredPress, known: KnownQuestion | null, mem: LoopMem) => Facts;
	readonly lastCallAt: (q: string) => CallClock;
	readonly retainReceipt: (sourceName: string, q: string, receipt: ConfirmedFact, at: number) => void;
	readonly recordPressRow: (row: StoredPress, notifySignIn: boolean) => void;
	readonly waitAction: (q: string, sourceName: string, until: number | null, reason: WaitReason) => Promise<void>;
};

const MAX_SAME_REV_STALES = 4;

type FinalAction = Extract<Action, { readonly kind: "final" }>;
type Pending = { readonly kind: "none" | "revert_written" } | { readonly kind: "sent_why"; readonly why: RefusedWhy };
type LoopState = {
	row: StoredPress;
	receipt: ConfirmedFact | undefined;
	pending: Pending;
	sentLiveSince: number | undefined;
	lastLook: LookFact | undefined;
	sentLookFails: number;
	sentLookRetryAt: number | undefined;
	writeErrAttempt: number;
	staleRev: number;
	staleCount: number;
};

/** Sleeps `ms` unconditionally until the timer fires or `signal` aborts. */
export function sleepFixed(clock: DeskClock, ms: number, signal: AbortSignal): Promise<void> {
	if (signal.aborted) return Promise.resolve();
	return new Promise((resolve) => {
		const finish = () => {
			clock.clearTimeout(timer);
			signal.removeEventListener("abort", finish);
			resolve();
		};
		const timer = clock.setTimeout(finish, ms);
		signal.addEventListener("abort", finish, { once: true });
	});
}

/** Retries a store read with growing backoff until it succeeds or `stopSignal` aborts. */
export async function storeRead<T>(host: ReadHost, fn: () => Promise<T>): Promise<T | undefined> {
	for (let attempt = 0; !host.stopSignal.aborted; attempt++) {
		try {
			return await fn();
		} catch (error) {
			if (host.stopSignal.aborted) return undefined;
			logErr(host, "phone-desk: store read failed", error);
			await sleepFixed(host.clock, retryDelay(host, attempt), host.stopSignal);
		}
	}
	return undefined;
}

/** Runs the single owner loop for question `q`: oldest non-final row first until none remain or `stopSignal` aborts. */
export async function runQuestionLoop(q: string, host: DeliveryHost): Promise<void> {
	while (!host.stopSignal.aborted) {
		const openRows = await storeRead(host, () => host.store.openForQ({ q }, host.liveCtx()!));
		if (openRows === undefined || openRows.length === 0) return;
		if (!(await drivePress(openRows[0]!, host))) return;
	}
}

async function drivePress(initial: StoredPress, host: DeliveryHost): Promise<boolean> {
	const st: LoopState = {
		row: initial,
		receipt: undefined,
		pending: { kind: "none" },
		sentLiveSince: undefined,
		lastLook: undefined,
		sentLookFails: 0,
		sentLookRetryAt: undefined,
		writeErrAttempt: 0,
		staleRev: -1,
		staleCount: 0,
	};
	while (!host.stopSignal.aborted && st.row.step !== "final") {
		if (st.row.step !== "sent" || (st.pending.kind === "sent_why" && st.row.sentWhy !== ""))
			st.pending = { kind: "none" };
		if (st.pending.kind !== "none") {
			const ok =
				st.pending.kind === "sent_why"
					? (await tryWrite(host, st, { kind: "sent_why", sentWhy: st.pending.why }, false)) !== undefined
					: await writeWait(host, st);
			if (!ok) return false;
			if (st.pending.kind === "sent_why" && st.row.sentWhy !== "") st.pending = { kind: "none" };
			continue;
		}
		const known = await storeRead(host, () => host.store.question({ q: st.row.q }, host.liveCtx()!));
		if (known === undefined || host.stopSignal.aborted) return false;
		const base = withFilledWords(st.row, known);
		const action = decide(base, buildAndLatch(host, st, known, base), host.clock.now());
		if (action.kind === "none") return true;
		if (action.kind === "wait") {
			host.ensureRunning();
			await host.waitAction(st.row.q, st.row.source, action.until, action.reason);
		} else {
			const ok =
				action.kind === "final"
					? await commitFinal(host, st, action)
					: action.kind === "write_wait"
						? await writeWait(host, st)
						: action.kind === "send"
							? await executeSend(host, st, action.question, known)
							: await performLook(host, st, known);
			if (!ok) return false;
		}
	}
	return !host.stopSignal.aborted && st.row.step === "final";
}

async function waitGuard(host: DeliveryHost, lastAt: number): Promise<boolean> {
	const gap = host.timings.sourceGuardMs - (host.clock.now() - lastAt);
	if (gap <= 0) return false;
	await sleepFixed(host.clock, gap, host.stopSignal);
	return true;
}

async function performLook(host: DeliveryHost, st: LoopState, known: KnownQuestion | null): Promise<boolean> {
	host.ensureRunning();
	const signal = host.runSignal();
	if (signal === undefined || signal.aborted) return true;
	const source = host.sourceByName(st.row.source);
	if (source === undefined) {
		recordLookFault(host, st, host.clock.now());
		return true;
	}
	const calls = host.lastCallAt(st.row.q);
	if (await waitGuard(host, calls.look)) return !host.stopSignal.aborted;
	const startedAt = host.clock.now();
	calls.look = startedAt;
	let timeoutMs = source.timeouts.lookMs;
	if (st.row.step === "sent" && st.sentLiveSince !== undefined) {
		const remain = st.sentLiveSince + host.timings.sentLookMaxMs - startedAt;
		if (remain <= 0) return true;
		timeoutMs = Math.min(timeoutMs, remain);
	}
	const target = { q: st.row.q, address: known?.address || st.row.address, lookup: known?.lookup ?? st.row.lookup };
	let result: Looked;
	try {
		result = await callSource(host, timeoutMs, signal, (ctx) => source.look(target, ctx));
	} catch (error) {
		if (host.stopSignal.aborted) return false;
		if (!signal.aborted) {
			logErr(host, `phone-desk: look for ${st.row.press}`, error);
			recordLookFault(host, st, startedAt);
		}
		return true;
	}
	if (host.stopSignal.aborted) return false;
	if (result.kind === "open" && result.q !== st.row.q) {
		logErr(host, `phone-desk: look returned wrong question ${result.q} for ${st.row.q}`, new Error("wrong q"));
		recordLookFault(host, st, startedAt);
		return true;
	}
	if (result.kind === "answered") {
		st.receipt = { answer: result.answer, by: result.by };
		host.retainReceipt(st.row.source, st.row.q, st.receipt, host.clock.now());
	} else st.lastLook = { kind: result.kind, startedAt };
	st.sentLookFails = 0;
	st.sentLookRetryAt = undefined;
	return true;
}

async function executeSend(
	host: DeliveryHost,
	st: LoopState,
	planned: SourceQuestion,
	known: KnownQuestion | null,
): Promise<boolean> {
	const signal = host.runSignal();
	if (signal === undefined || signal.aborted) return true;
	const source = host.sourceByName(st.row.source);
	if (source === undefined) return writeWait(host, st);
	// 250 ms repeat-call guard before prepare (never placed between prepare and send).
	const calls = host.lastCallAt(st.row.q);
	if (await waitGuard(host, Math.max(calls.prepare, calls.send))) return !host.stopSignal.aborted;
	calls.prepare = host.clock.now();

	let prepared: Prepared;
	try {
		prepared = await callSource(host, source.timeouts.prepareMs, signal, (ctx) =>
			source.prepare(planned, st.row.answers, ctx),
		);
	} catch (error) {
		if (host.stopSignal.aborted) return false;
		logErr(host, `phone-desk: prepare for ${st.row.press}`, error);
		return writeWait(host, st);
	}
	if (host.stopSignal.aborted) return false;
	if (prepared.kind === "not_now") return writeWait(host, st);
	const effRow = withFilledWords(st.row, known);
	const afterPrep = decide(effRow, buildAndLatch(host, st, known, effRow), host.clock.now());
	if (prepared.kind === "refused")
		return commitFinal(
			host,
			st,
			afterPrep.kind === "final"
				? afterPrep
				: { kind: "final", state: "refused", why: prepared.why, by: "", answer: [] },
		);
	if (afterPrep.kind === "final") return commitFinal(host, st, afterPrep);
	if (afterPrep.kind !== "send" || afterPrep.question.version !== planned.version) return writeWait(host, st);

	let missingWords: readonly Words[] | undefined;
	if (st.row.originalWords.length === 0) {
		const filled = reconstructOriginalWords(planned.parts, st.row.answers);
		if (filled === null)
			return commitFinal(host, st, { kind: "final", state: "refused", why: "bad_answer", by: "", answer: [] });
		missingWords = filled;
	}
	const sentWrite = await tryWrite(
		host,
		st,
		{
			kind: "sent",
			address: planned.address,
			lookup: planned.lookup,
			...(missingWords ? { originalWords: [...missingWords] } : {}),
		},
		false,
	);
	if (sentWrite === undefined) return false;
	if (sentWrite === "retry") {
		if (st.row.step === "sent") st.pending = { kind: "revert_written" };
		return true;
	}
	// Same check in the exact same turn after `sent` commits; zero `await` before starting `source.send`.
	const asWritten = { ...st.row, step: "written" as const };
	const postWrite = decide(asWritten, buildAndLatch(host, st, known, asWritten), host.clock.now());
	if (postWrite.kind !== "send" || postWrite.question.version !== planned.version) {
		st.pending = { kind: "revert_written" };
		return writeWait(host, st);
	}
	calls.send = host.clock.now();
	let sent: Sent;
	try {
		sent = await callSource(host, source.timeouts.sendMs, signal, (ctx) =>
			source.send(planned, st.row.answers, planned.version, ctx),
		);
	} catch (error) {
		if (host.stopSignal.aborted) return false;
		logErr(host, `phone-desk: send for ${st.row.press}`, error);
		resetSent(host, st, known);
		return true;
	}
	if (host.stopSignal.aborted) return false;
	if (sent.kind === "taken") {
		st.receipt = { answer: sent.answer, by: sent.by };
		host.retainReceipt(st.row.source, st.row.q, st.receipt, host.clock.now());
		const settled = decide(st.row, buildAndLatch(host, st, known, st.row), host.clock.now());
		return settled.kind === "final" ? commitFinal(host, st, settled) : true;
	}
	if (sent.kind === "not_now") {
		st.pending = { kind: "revert_written" };
		return writeWait(host, st);
	}
	resetSent(host, st, known);
	if (sent.kind === "refused") {
		st.pending = { kind: "sent_why", why: sent.why };
		const wrote = await tryWrite(host, st, { kind: "sent_why", sentWhy: sent.why }, false);
		if (wrote === undefined) return false;
		if (wrote === "ok" || st.row.sentWhy !== "") st.pending = { kind: "none" };
	}
	return true;
}

function recordLookFault(host: DeliveryHost, st: LoopState, startedAt: number): void {
	if (st.row.step === "sent") st.sentLookRetryAt = host.clock.now() + retryDelay(host, st.sentLookFails++);
	else st.lastLook = { kind: "fault", startedAt };
}

function resetSent(host: DeliveryHost, st: LoopState, known: KnownQuestion | null): void {
	st.sentLiveSince = host.buildFacts(st.row, known, st).deskState === "live" ? host.clock.now() : undefined;
	st.lastLook = st.sentLookRetryAt = undefined;
	st.sentLookFails = 0;
}

async function writeWait(host: DeliveryHost, st: LoopState): Promise<boolean> {
	const now = host.clock.now() as EpochMs;
	const res = await tryWrite(
		host,
		st,
		{ kind: "written_wait", at: now, retryAt: (now + retryDelay(host, st.row.tries)) as EpochMs },
		false,
	);
	if (res === undefined) return false;
	if (res === "ok" || st.row.step === "written") {
		st.pending = { kind: "none" };
		st.lastLook = undefined;
	}
	return true;
}

async function commitFinal(host: DeliveryHost, st: LoopState, action: FinalAction): Promise<boolean> {
	if (action.state === "arrived" || action.state === "already") st.receipt = { answer: action.answer, by: action.by };
	return (
		(await tryWrite(
			host,
			st,
			{
				kind: "final",
				state: action.state,
				why: action.why,
				by: action.by,
				answer: [...action.answer],
				at: host.clock.now() as EpochMs,
			},
			true,
		)) !== undefined
	);
}

async function tryWrite(
	host: DeliveryHost,
	st: LoopState,
	op: StepOp,
	alwaysNotify: boolean,
): Promise<"ok" | "retry" | undefined> {
	const expectedRev = st.row.rev;
	const prevWhy = st.row.why;
	const clearStale = () => {
		st.staleRev = -1;
		st.staleCount = 0;
	};
	try {
		const res = await host.store.step({ press: st.row.press, expectedRev, op }, host.liveCtx()!);
		st.writeErrAttempt = 0;
		if (res.row === null) return undefined;
		st.row = res.row;
		host.recordPressRow(res.row, res.kind === "stale" || alwaysNotify || prevWhy !== res.row.why);
		if (res.kind === "ok") {
			clearStale();
			return "ok";
		}
		if (res.row.rev === expectedRev) {
			st.staleCount = st.staleRev === expectedRev ? st.staleCount + 1 : 1;
			st.staleRev = expectedRev;
			if (st.staleCount >= MAX_SAME_REV_STALES) {
				logErr(
					host,
					`phone-desk: store repeatedly refused ${op.kind} for ${st.row.press} at rev ${expectedRev}`,
					new Error("stale_same_rev"),
				);
				return undefined;
			}
		} else clearStale();
		return "retry";
	} catch (error) {
		if (host.stopSignal.aborted) return undefined;
		logErr(host, `phone-desk: store write for ${st.row.press}`, error);
		await sleepFixed(host.clock, retryDelay(host, st.writeErrAttempt++), host.stopSignal);
		if (host.stopSignal.aborted) return undefined;
		const got = await storeRead(host, () => host.store.getPress({ press: st.row.press }, host.liveCtx()!));
		if (got === undefined || got === null) return undefined;
		st.row = got;
		if (got.rev !== expectedRev) clearStale();
		if (got.step === "written") st.lastLook = undefined;
		host.recordPressRow(got, got.rev > expectedRev);
		return "retry";
	}
}

function withFilledWords(row: StoredPress, known: KnownQuestion | null): StoredPress {
	if (row.originalWords.length > 0 || known === null || known.parts.length === 0) return row;
	const filled = reconstructOriginalWords(known.parts, row.answers);
	return filled === null ? row : { ...row, originalWords: [...filled] };
}

function buildAndLatch(host: DeliveryHost, st: LoopState, known: KnownQuestion | null, row: StoredPress): Facts {
	let facts = host.buildFacts(row, known, st);
	if (facts.confirmed !== undefined) st.receipt = facts.confirmed;
	if (row.step === "sent" && facts.deskState === "live" && st.sentLiveSince === undefined) {
		st.sentLiveSince = host.clock.now();
		facts = { ...facts, sentLiveSince: st.sentLiveSince };
	}
	if (row.step === "written" && facts.open !== undefined && st.lastLook !== undefined) {
		st.lastLook = undefined;
		facts = { ...facts, lastLook: undefined };
	}
	return facts;
}

async function callSource<T>(
	host: DeliveryHost,
	timeoutMs: number,
	parent: AbortSignal,
	fn: (ctx: Ctx) => Promise<T>,
): Promise<T> {
	const ctrl = new AbortController();
	const sig = AbortSignal.any([parent, ctrl.signal]);
	const timer = host.clock.setTimeout(() => ctrl.abort(new Error("source call deadline exceeded")), timeoutMs);
	try {
		return await Promise.race([
			host.runScoped(sig, fn),
			new Promise<never>((_r, reject) => {
				const fail = () => reject(sig.reason ?? new Error("aborted"));
				if (sig.aborted) fail();
				else sig.addEventListener("abort", fail, { once: true });
			}),
		]);
	} finally {
		host.clock.clearTimeout(timer);
	}
}

const logErr = (host: ReadHost, label: string, error: unknown): void => {
	const ctx = host.liveCtx();
	if (ctx !== undefined) reportError(label, error, ctx);
};
const retryDelay = (host: ReadHost, attempt: number): number =>
	host.timings.waitRetryMs[Math.min(attempt, host.timings.waitRetryMs.length - 1)]!;
