// Published `GET /desk` view: one serial SQLite transaction loop, no in-memory mirror caches, monotonic press rev.

import { type Context, type EpochMs, reportError } from "@earendil-works/pi-roam/v1";
import { type DeskClock, sleepFixed } from "./delivery.ts";
import {
	type DeskStore,
	type PublishedPressRow,
	type SyncEndedInput,
	type SyncOpenInput,
	wirePressOf,
} from "./store.ts";
import {
	type AgentRow,
	type DeskState,
	type Ended,
	PRESS_FINAL_SHOW_MS,
	type PressWord,
	type SourceQuestion,
	sameAgentRows,
	sameEndedList,
	sameExactWords,
	sameWireQuestions,
	toWireQuestion,
	type WireQuestion,
} from "./wire.ts";

const REFRESH_SEEN_MS = 24 * 60 * 60 * 1000;

export type PublishedPress = {
	readonly signIn: string;
	readonly rev: number;
	readonly open: boolean;
	readonly word: PressWord;
};
export type PublishedDesk = {
	readonly state: DeskState;
	readonly questions: readonly WireQuestion[];
	readonly ended: readonly Ended[];
	readonly presses: ReadonlyMap<string, PublishedPress>;
	readonly agents: readonly AgentRow[];
	readonly agentsTotal: number;
};
export type SyncedEnd = { readonly source: string; readonly q: string; readonly entry: Ended };
export type SyncBatchInput = {
	readonly state: DeskState;
	readonly open: readonly SyncOpenInput[];
	readonly openByKey: ReadonlyMap<string, SourceQuestion>;
	readonly ended: readonly SyncEndedInput[];
	readonly synced: readonly SyncedEnd[];
	readonly agents: readonly AgentRow[];
	readonly agentsTotal: number;
};
type VisibleDeps = {
	readonly store: DeskStore;
	readonly clock: DeskClock;
	readonly waitRetryMs: readonly number[];
	readonly stopSignal: AbortSignal;
	readonly liveCtx: () => Context | undefined;
	readonly takeInput: () => SyncBatchInput;
	readonly onSynced: (input: SyncBatchInput) => void;
	readonly onSharedPublished: () => void;
	readonly onPressUpdated: (signIn: string) => void;
};

const toPub = (r: PublishedPressRow): PublishedPress => ({
	signIn: r.signIn,
	rev: r.rev,
	open: r.open,
	word: wirePressOf(r),
});
const alive = (p: PublishedPress, cutoff: number): boolean => p.open || p.word.at > cutoff;
const samePress = (a: PressWord, b: PressWord): boolean =>
	a.state === b.state && a.why === b.why && a.by === b.by && a.at === b.at && sameExactWords(a.answer, b.answer);

/** Owns the single published `GET /desk` value and the serial SQLite sync loop that builds it. */
export class VisibleView {
	readonly #d: VisibleDeps;
	readonly #flushWaiters = new Set<{ readonly targetGen: number; readonly finish: (error?: unknown) => void }>();
	readonly #latestPresses = new Map<string, PublishedPress>();
	published: PublishedDesk = {
		state: "starting",
		questions: [],
		ended: [],
		presses: new Map(),
		agents: [],
		agentsTotal: 0,
	};
	#inputGen = 0;
	#publishedGen = 0;
	#syncing = false;
	#syncPending = false;
	#syncErrAttempt = 0;

	constructor(deps: VisibleDeps) {
		this.#d = deps;
	}

	seedPresses(rows: readonly PublishedPressRow[]): void {
		const next = new Map(this.published.presses);
		for (const row of rows) {
			const e = toPub(row);
			if ((this.#latestPresses.get(row.press)?.rev ?? -1) < e.rev) this.#latestPresses.set(row.press, e);
			if ((next.get(row.press)?.rev ?? -1) < e.rev) next.set(row.press, e);
		}
		this.published = { ...this.published, presses: next };
	}

	reset(resolveFlushes: boolean): void {
		this.published = {
			state: "starting",
			questions: [],
			ended: [],
			presses: this.published.presses,
			agents: [],
			agentsTotal: 0,
		};
		if (resolveFlushes) for (const w of [...this.#flushWaiters]) w.finish();
	}

	latestPressWord = (press: string): PressWord | undefined => this.#latestPresses.get(press)?.word;
	hasOpenPress = (): boolean => [...this.#latestPresses.values()].some((p) => p.open);

	prunePresses(now: number): ReadonlySet<string> {
		const cutoff = now - PRESS_FINAL_SHOW_MS;
		const signIns = new Set<string>();
		for (const [id, e] of this.#latestPresses)
			if (alive(e, cutoff)) signIns.add(e.signIn);
			else this.#latestPresses.delete(id);
		const kept = new Map<string, PublishedPress>();
		for (const [id, e] of this.published.presses)
			if (alive(e, cutoff)) {
				kept.set(id, e);
				signIns.add(e.signIn);
			}
		if (kept.size !== this.published.presses.size) this.published = { ...this.published, presses: kept };
		return signIns;
	}

	bumpInput(): void {
		this.#inputGen++;
		this.scheduleSync();
	}

	/** Tracks the latest committed press row for POST replies and schedules `syncDesk` to publish live snapshots atomically. */
	onPressRow(row: PublishedPressRow, forceNotify: boolean): void {
		const next = toPub(row);
		const prev = this.#latestPresses.get(row.press);
		if (prev !== undefined && prev.rev >= next.rev) return;
		this.#putLatest(row.press, next, this.#d.clock.now() - PRESS_FINAL_SHOW_MS);
		if (forceNotify || !prev || prev.open !== next.open || !next.open || !samePress(prev.word, next.word))
			this.bumpInput();
	}

	/** Waits until inputs present when called commit to SQLite (bounded to one new batch under churn). */
	async flush(ctx: Context): Promise<void> {
		const targetGen = this.#inputGen;
		const done = () => this.#publishedGen >= targetGen || this.#d.stopSignal.aborted || ctx.abortSignal?.aborted;
		if (done()) return;
		this.scheduleSync();
		if (done()) return;
		const signal = ctx.abortSignal;
		await new Promise<void>((resolve, reject) => {
			const waiter = {
				targetGen,
				finish: (error?: unknown) => {
					signal?.removeEventListener("abort", onAbort);
					this.#flushWaiters.delete(waiter);
					if (error === undefined) resolve();
					else reject(error);
				},
			};
			const onAbort = () => waiter.finish();
			signal?.addEventListener("abort", onAbort, { once: true });
			this.#flushWaiters.add(waiter);
		});
	}

	scheduleSync(): void {
		if (this.#d.stopSignal.aborted) return;
		if (this.#syncing) {
			this.#syncPending = true;
			return;
		}
		const batchGen = this.#inputGen;
		const input = this.#d.takeInput();
		if (input.state !== "live") {
			this.#publish(input.state, [], [], input.agents, input.agentsTotal, undefined);
			if (input.ended.length === 0) {
				this.#finishGen(batchGen);
				return;
			}
		}
		if (!this.#d.liveCtx()) return;
		this.#syncing = true;
		void this.#commitBatch(input, batchGen).finally(() => {
			this.#syncing = false;
			if (this.#syncPending && !this.#d.stopSignal.aborted) {
				this.#syncPending = false;
				this.scheduleSync();
			}
		});
	}

	#putLatest(id: string, e: PublishedPress, cutoff: number): void {
		if ((this.#latestPresses.get(id)?.rev ?? -1) >= e.rev) return;
		if (alive(e, cutoff)) this.#latestPresses.set(id, e);
		else this.#latestPresses.delete(id);
	}

	#publish(
		state: DeskState,
		questions: readonly WireQuestion[],
		ended: readonly Ended[],
		agents: readonly AgentRow[],
		agentsTotal: number,
		synced: readonly PublishedPressRow[] | undefined,
	): void {
		const cutoff = this.#d.clock.now() - PRESS_FINAL_SHOW_MS;
		const presses = new Map<string, PublishedPress>();
		const notify = new Set<string>();
		const items: [string, PublishedPress][] = [];
		if (synced !== undefined) {
			for (const row of synced) {
				const e = toPub(row);
				this.#putLatest(row.press, e, cutoff);
				items.push([row.press, e]);
			}
		} else {
			for (const [id, e] of this.#latestPresses)
				if (alive(e, cutoff)) items.push([id, e]);
				else this.#latestPresses.delete(id);
		}
		for (const [id, e] of items) {
			const prev = this.published.presses.get(id);
			if (prev && prev.rev > e.rev) {
				if (alive(prev, cutoff)) presses.set(id, prev);
			} else {
				presses.set(id, e);
				if (!prev || (e.rev > prev.rev && !samePress(prev.word, e.word))) notify.add(e.signIn);
			}
		}
		const changed =
			this.published.state !== state ||
			!sameWireQuestions(this.published.questions, questions) ||
			!sameEndedList(this.published.ended, ended) ||
			!sameAgentRows(this.published.agents, agents) ||
			this.published.agentsTotal !== agentsTotal;
		this.published = { state, questions, ended, presses, agents, agentsTotal };
		if (changed) this.#d.onSharedPublished();
		for (const s of notify) this.#d.onPressUpdated(s);
	}

	async #commitBatch(input: SyncBatchInput, batchGen: number): Promise<void> {
		try {
			const live = input.state === "live";
			const res = await this.#d.store.syncDesk(
				{
					live,
					open: live ? [...input.open] : [],
					ended: [...input.ended],
					now: this.#d.clock.now() as EpochMs,
					refreshMs: REFRESH_SEEN_MS,
				},
				this.#d.liveCtx()!,
			);
			if (this.#d.stopSignal.aborted) return;
			this.#syncErrAttempt = 0;
			this.#d.onSynced(input);
			if (live) {
				const qs = res.visible.flatMap((v) => {
					const raw = input.openByKey.get(`${v.source}\0${v.q}`);
					return raw ? [toWireQuestion(raw, v.open, v.unsure)] : [];
				});
				this.#publish("live", qs, res.ended, input.agents, input.agentsTotal, res.presses);
			}
			this.#finishGen(batchGen);
		} catch (error) {
			if (this.#d.stopSignal.aborted) return;
			const ctx = this.#d.liveCtx();
			if (ctx) reportError("phone-desk: syncing visible desk", error, ctx);
			for (const w of [...this.#flushWaiters]) if (w.targetGen <= batchGen) w.finish(error);
			await sleepFixed(
				this.#d.clock,
				this.#d.waitRetryMs[Math.min(this.#syncErrAttempt++, this.#d.waitRetryMs.length - 1)]!,
				this.#d.stopSignal,
			);
			if (!this.#d.stopSignal.aborted) this.#syncPending = true;
		}
	}

	#finishGen(batchGen: number): void {
		this.#publishedGen = Math.max(this.#publishedGen, batchGen);
		for (const w of [...this.#flushWaiters]) if (this.#publishedGen >= w.targetGen) w.finish();
	}
}
