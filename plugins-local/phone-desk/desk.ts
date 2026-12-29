// Core coordinator of the phone desk: lifecycle, supervised followers, held requests, cursors, lost-take recovery, and press loops.

import { randomBytes } from "node:crypto";
import { type Context, type Ctx, type EpochMs, reportError } from "@earendil-works/pi-roam/v1";
import type { AgentsSnapshot } from "./agents.ts";
import type { ConfirmedFact, Facts, WaitReason } from "./decide.ts";
import {
	type CallClock,
	DEFAULT_TIMINGS,
	type DeliveryHost,
	type DeskClock,
	type DeskTimings,
	type LoopMem,
	type ResolvedTimings,
	runQuestionLoop,
	SYSTEM_CLOCK,
	sleepFixed,
	storeRead,
} from "./delivery.ts";
import type { OpenPress, Source, SourceSnapshot } from "./source.ts";
import {
	type DeskStore,
	type KnownQuestion,
	type StoredPress,
	type SyncEndedInput,
	type SyncOpenInput,
	wirePressOf,
} from "./store.ts";
import { type SyncBatchInput, type SyncedEnd, VisibleView } from "./visible.ts";
import {
	compareWords,
	contentHash,
	type DeskState,
	type DeskWord,
	ENDED_KEEP_MS,
	type Ended,
	mergeBy,
	PAGES,
	PRESS_FINAL_SHOW_MS,
	PRESS_KEEP_MS,
	type PressBody,
	type PressWord,
	type SourceQuestion,
	WIRE_VERSION,
} from "./wire.ts";

export type { DeskClock, DeskStore, DeskTimings };

const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000;

/** Construction options for `PhoneDesk`. */
export type DeskOptions = {
	readonly store: DeskStore;
	readonly sources: readonly Source[];
	readonly followAgents: (onChange: (snapshot: AgentsSnapshot) => void, ctx: Context) => Promise<void>;
	readonly runScoped: <T>(signal: AbortSignal, fn: (ctx: Ctx) => Promise<T>) => Promise<T>;
	readonly timings?: DeskTimings;
	readonly clock?: DeskClock;
};

type SourceState = {
	readonly source: Source;
	ready: boolean;
	noHc: boolean;
	openByQ: ReadonlyMap<string, SourceQuestion>;
	readonly pendingEnded: Map<string, Ended>;
};

const wakeAll = (set: ReadonlySet<() => void> | undefined): void => {
	if (set !== undefined) for (const fn of [...set]) fn();
};

function retainSourceEnd(s: SourceState, entry: Ended): void {
	const prev = s.pendingEnded.get(entry.q);
	if (prev === undefined || (entry.how === "answered" && prev.how !== "answered")) s.pendingEnded.set(entry.q, entry);
	else if (entry.how === "answered" && compareWords(prev.answer, entry.answer) === "same") {
		const by = mergeBy(prev.by, entry.by);
		if (by !== prev.by) s.pendingEnded.set(entry.q, { ...prev, by });
	}
}

/** Coordinates sources, committed `GET /desk` snapshots, held requests, and one owner delivery loop per question. */
export class PhoneDesk {
	readonly #store: DeskStore;
	readonly #sources = new Map<string, SourceState>();
	readonly #followAgents: DeskOptions["followAgents"];
	readonly #clock: DeskClock;
	readonly #t: ResolvedTimings;
	readonly #boot = randomBytes(3).toString("hex");
	readonly #stopCtrl = new AbortController();
	readonly #view: VisibleView;
	readonly #host: DeliveryHost;
	readonly #loops = new Map<string, Promise<void>>();
	readonly #rerunLoops = new Set<string>();
	readonly #openPresses = new Map<string, StoredPress>();
	readonly #lastCallByQ = new Map<string, CallClock>();
	readonly #stateWaiters = new Set<() => void>();
	readonly #holdsBySignIn = new Map<string, Set<() => void>>();
	readonly #privateCursor = new Map<string, number>();
	readonly #init = Promise.withResolvers<void>();

	#pi = "";
	#ready = false;
	#globalSeq = 0;
	#sharedSeq = 0;
	#agents: AgentsSnapshot = { kind: "connecting", agents: [], total: 0 };
	#running: AbortController | undefined;
	#activeHolds = 0;
	#lastPhoneAt = 0;
	#idleTimer: unknown;
	#pruneTimer: unknown;
	#memoryPruneTimer: unknown;
	#liveCtx: Context | undefined;
	#stopped = false;

	constructor(options: DeskOptions) {
		this.#store = options.store;
		for (const source of options.sources) {
			if (source.name === "" || this.#sources.has(source.name))
				throw new Error(`phone-desk: duplicate or empty source name "${source.name}"`);
			this.#sources.set(source.name, {
				source,
				ready: false,
				noHc: false,
				openByQ: new Map(),
				pendingEnded: new Map(),
			});
		}
		this.#followAgents = options.followAgents;
		this.#clock = options.clock ?? SYSTEM_CLOCK;
		this.#t = { ...DEFAULT_TIMINGS, ...options.timings };
		this.#view = new VisibleView({
			store: this.#store,
			clock: this.#clock,
			waitRetryMs: this.#t.waitRetryMs,
			stopSignal: this.#stopCtrl.signal,
			liveCtx: () => this.#liveCtx,
			takeInput: () => this.#takeSyncInput(),
			onSynced: (input) => {
				const acked = new Map<SourceState, string[]>();
				for (const { source, q, entry } of input.synced) {
					const s = this.#sources.get(source);
					if (s?.pendingEnded.get(q) !== entry) continue;
					s.pendingEnded.delete(q);
					const list = acked.get(s) ?? [];
					list.push(q);
					acked.set(s, list);
				}
				for (const [s, qs] of acked) s.source.stored?.(qs);
			},
			onSharedPublished: () => {
				this.#sharedSeq = ++this.#globalSeq;
				for (const holds of this.#holdsBySignIn.values()) wakeAll(holds);
			},
			onPressUpdated: (signIn) => {
				this.#privateCursor.set(signIn, ++this.#globalSeq);
				wakeAll(this.#holdsBySignIn.get(signIn));
			},
		});
		this.#host = {
			store: this.#store,
			sourceByName: (name) => this.#sources.get(name)?.source,
			clock: this.#clock,
			timings: this.#t,
			stopSignal: this.#stopCtrl.signal,
			liveCtx: () => this.#liveCtx,
			runSignal: () => this.#running?.signal,
			ensureRunning: () => this.#ensureRunning(),
			runScoped: options.runScoped,
			buildFacts: (row, known, mem) => this.#buildFacts(row, known, mem),
			lastCallAt: (q) => {
				const cur = this.#lastCallByQ.get(q) ?? { prepare: -Infinity, send: -Infinity, look: -Infinity };
				this.#lastCallByQ.set(q, cur);
				return cur;
			},
			retainReceipt: (sourceName, q, receipt, at) => {
				const s = this.#sources.get(sourceName);
				if (s !== undefined) retainSourceEnd(s, { q, how: "answered", by: receipt.by, answer: receipt.answer, at });
			},
			recordPressRow: (row, notify) => {
				this.#trackPressRow(row);
				this.#view.onPressRow(row, notify);
			},
			waitAction: (q, sourceName, until, reason) => this.#waitAction(q, sourceName, until, reason),
		};
		this.#init.promise.catch(() => {});
	}

	cursorFor = (signIn: string): string =>
		`${this.#boot}.${Math.max(this.#sharedSeq, this.#privateCursor.get(signIn) ?? 0)}`;

	async ready(ctx: Context): Promise<void> {
		const sig = ctx.abortSignal;
		if (sig?.aborted) throw sig.reason;
		if (this.#ready) return;
		if (sig === undefined) return this.#init.promise;
		await new Promise<void>((resolve, reject) => {
			const onAbort = () => reject(sig.reason);
			sig.addEventListener("abort", onAbort, { once: true });
			this.#init.promise.finally(() => sig.removeEventListener("abort", onAbort)).then(resolve, reject);
		});
	}

	/** Loads persisted SQLite state, starts open press owner loops, and runs until `ctx` aborts. */
	async start(ctx: Context): Promise<void> {
		this.#liveCtx = ctx;
		ctx.abortSignal?.addEventListener("abort", () => this.stop(), { once: true });
		try {
			const pi = await storeRead(this.#host, () => this.#store.pi(ctx));
			if (pi === undefined || this.#stopped) return;
			this.#pi = pi;
			const [openRows, recentRows] = await Promise.all([
				storeRead(this.#host, () => this.#store.open(ctx)),
				storeRead(this.#host, () =>
					this.#store.recentFinal({ since: (this.#clock.now() - PRESS_FINAL_SHOW_MS) as EpochMs }, ctx),
				),
			]);
			if (openRows === undefined || recentRows === undefined || this.#stopped) return;
			this.#view.seedPresses([...recentRows, ...openRows]);
			for (const row of openRows) this.#openPresses.set(row.press, row);
			for (const [name, s] of this.#sources) if (s.source.presses !== undefined) this.#notifyPresses(name, s.source);
			const pruneOnce = () =>
				this.#store.prune({ before: (this.#clock.now() - PRESS_KEEP_MS) as EpochMs }, ctx).catch((e) => {
					if (!this.#stopped) reportError("phone-desk: pruning old presses", e, ctx);
				});
			await pruneOnce();
			if (this.#stopped) return;
			this.#ready = true;
			this.#init.resolve();
			this.#pruneTimer = this.#clock.setInterval(() => !this.#stopped && void pruneOnce(), PRUNE_EVERY_MS);
			this.#memoryPruneTimer = this.#clock.setInterval(
				() => !this.#stopped && this.#pruneMemory(this.#clock.now()),
				this.#t.memoryPruneMs,
			);
			if (openRows.length > 0) {
				this.#ensureRunning();
				for (const q of new Set(openRows.map((r) => r.q))) this.#ensureLoop(q);
			}
			if (ctx.abortSignal && !ctx.abortSignal.aborted)
				await new Promise<void>((r) => ctx.abortSignal!.addEventListener("abort", () => r(), { once: true }));
		} catch (error) {
			if (!this.#ready) this.#init.reject(error);
			if (!this.#stopped) throw error;
		} finally {
			if (!this.#ready) this.#init.reject(ctx.abortSignal?.reason ?? new Error("phone-desk: stopped"));
			this.stop();
		}
	}

	stop(): void {
		if (this.#stopped) return;
		this.#stopped = true;
		this.#stopCtrl.abort();
		if (this.#idleTimer !== undefined) this.#clock.clearTimeout(this.#idleTimer);
		if (this.#pruneTimer !== undefined) this.#clock.clearInterval(this.#pruneTimer);
		if (this.#memoryPruneTimer !== undefined) this.#clock.clearInterval(this.#memoryPruneTimer);
		this.#idleTimer = this.#pruneTimer = this.#memoryPruneTimer = undefined;
		this.#lastCallByQ.clear();
		this.#stopRunning();
		for (const holds of this.#holdsBySignIn.values()) wakeAll(holds);
		wakeAll(this.#stateWaiters);
		this.#view.reset(true);
	}

	async waitForChange(
		since: string,
		holdSeconds: number,
		signIn: string,
		maxHolds: number,
		ctx: Context,
	): Promise<void> {
		if (!this.#ready) await this.ready(ctx);
		this.#touch();
		if (since !== this.cursorFor(signIn) || holdSeconds <= 0 || this.#stopped || ctx.abortSignal?.aborted) return;
		const holds = this.#holdsBySignIn.get(signIn) ?? new Set<() => void>();
		this.#holdsBySignIn.set(signIn, holds);
		const { promise, resolve } = Promise.withResolvers<void>();
		const finish = () => resolve();
		while (holds.size >= maxHolds) {
			const [oldest] = holds;
			if (oldest === undefined) break;
			holds.delete(oldest);
			oldest();
		}
		holds.add(finish);
		this.#activeHolds++;
		if (this.#idleTimer !== undefined) this.#clock.clearTimeout(this.#idleTimer);
		this.#idleTimer = undefined;
		const timer = this.#clock.setTimeout(finish, holdSeconds * 1000);
		ctx.abortSignal?.addEventListener("abort", finish, { once: true });
		try {
			await promise;
		} finally {
			this.#clock.clearTimeout(timer);
			ctx.abortSignal?.removeEventListener("abort", finish);
			holds.delete(finish);
			if (holds.size === 0) this.#holdsBySignIn.delete(signIn);
			this.#activeHolds--;
			this.#touch();
		}
	}

	async flushQuestions(ctx: Context): Promise<void> {
		if (!this.#ready) await this.ready(ctx);
		this.#touch();
		await this.#view.flush(ctx);
	}

	snapshotSync(signIn: string): DeskWord {
		this.#touch();
		const now = this.#clock.now();
		this.#pruneMemory(now);
		const view = this.#view.published;
		return {
			v: WIRE_VERSION,
			pi: this.#pi,
			cursor: this.cursorFor(signIn),
			at: now,
			state: view.state,
			questions: view.questions,
			ended: view.state === "live" ? view.ended.filter((e) => e.at > now - ENDED_KEEP_MS) : [],
			presses: [...view.presses.values()].filter((e) => e.signIn === signIn).map((e) => e.word),
			agents: view.agents,
			agentsTotal: view.agentsTotal,
			pages: PAGES,
		};
	}

	async snapshot(signIn: string, ctx: Context): Promise<DeskWord> {
		await this.flushQuestions(ctx);
		return this.snapshotSync(signIn);
	}

	async press(body: PressBody, signIn: string, ctx: Context): Promise<PressWord> {
		if (!this.#ready) await this.ready(ctx);
		this.#touch();
		const now = this.#clock.now() as EpochMs;
		this.#pruneMemory(now);
		let result: Awaited<ReturnType<DeskStore["take"]>>;
		try {
			result = await this.#store.take(
				{
					press: body.press,
					pi: body.pi,
					q: body.q,
					signIn,
					hash: contentHash(body.pi, body.q, body.answers),
					answers: [...body.answers],
					at: now,
				},
				ctx,
			);
		} catch (error) {
			if (!this.#stopped && this.#liveCtx !== undefined) {
				void storeRead(this.#host, () => this.#store.getPress({ press: body.press }, this.#liveCtx!)).then(
					(row) => {
						if (this.#stopped || !row) return;
						this.#trackPressRow(row);
						this.#view.onPressRow(row, true);
						if (row.open) this.#ensureLoop(row.q);
					},
				);
			}
			throw error;
		}
		if (result.kind === "conflict")
			return {
				v: WIRE_VERSION,
				press: body.press,
				q: body.q,
				state: "refused",
				why: "name_used",
				by: "",
				answer: [],
				at: now,
			};
		this.#trackPressRow(result.row);
		this.#view.onPressRow(result.row, result.kind === "created");
		if (result.row.open) this.#ensureLoop(result.row.q);
		return this.#view.latestPressWord(result.row.press) ?? wirePressOf(result.row);
	}

	#touch(): void {
		if (this.#stopped) return;
		this.#lastPhoneAt = this.#clock.now();
		this.#ensureRunning();
		this.#scheduleIdleCheck();
	}

	#scheduleIdleCheck(): void {
		if (this.#idleTimer !== undefined) this.#clock.clearTimeout(this.#idleTimer);
		this.#idleTimer = undefined;
		if (this.#stopped || this.#running === undefined || this.#activeHolds > 0 || this.#view.hasOpenPress()) return;
		const waitMs =
			this.#lastPhoneAt === 0 ? 0 : Math.max(0, this.#lastPhoneAt + this.#t.idleStopMs - this.#clock.now());
		this.#idleTimer = this.#clock.setTimeout(() => {
			this.#idleTimer = undefined;
			if (this.#stopped || this.#activeHolds > 0 || this.#view.hasOpenPress()) return;
			if (this.#lastPhoneAt > 0 && this.#clock.now() - this.#lastPhoneAt < this.#t.idleStopMs)
				this.#scheduleIdleCheck();
			else this.#stopRunning();
		}, waitMs);
	}

	#resetFollowers(): void {
		for (const s of this.#sources.values()) {
			s.ready = s.noHc = false;
			s.openByQ = new Map();
		}
		this.#agents = { kind: "connecting", agents: [], total: 0 };
	}

	#ensureRunning(): void {
		if (this.#running !== undefined || this.#stopped) return;
		const running = new AbortController();
		this.#running = running;
		const { signal } = running;
		this.#resetFollowers();
		this.#onStateInput();
		for (const s of this.#sources.values()) {
			void this.#supervise(
				"phone-desk: source follower failed",
				(ctx, active) =>
					s.source.follow((snap: SourceSnapshot) => {
						if (!active()) return;
						s.ready = snap.ready;
						s.noHc = snap.noHc === true;
						s.openByQ = new Map(snap.open.map((q) => [q.q, q]));
						for (const q of s.openByQ.values())
							if (q.real !== false && s.pendingEnded.get(q.q)?.how === "gone") s.pendingEnded.delete(q.q);
						for (const e of snap.ended) {
							const openQ = s.openByQ.get(e.q);
							if (e.how === "gone" && openQ !== undefined && openQ.real !== false) continue;
							retainSourceEnd(s, e);
						}
						this.#onStateInput();
					}, ctx),
				() => {
					s.ready = s.noHc = false;
					s.openByQ = new Map();
				},
				signal,
			);
		}
		void this.#supervise(
			"phone-desk: agent follower failed",
			(ctx, active) =>
				this.#followAgents((snap) => {
					if (!active()) return;
					this.#agents = snap;
					this.#onStateInput();
				}, ctx),
			() => {
				this.#agents = { kind: "connecting", agents: [], total: 0 };
			},
			signal,
		);
	}

	#stopRunning(): void {
		this.#running?.abort();
		this.#running = undefined;
		this.#resetFollowers();
		this.#view.reset(false);
	}

	async #supervise(
		errorLabel: string,
		run: (ctx: Ctx, active: () => boolean) => Promise<void>,
		onDrop: () => void,
		signal: AbortSignal,
	): Promise<void> {
		let attempt = 0;
		const stableMs = this.#t.reconnectRetryMs.at(-1) ?? 5_000;
		while (!signal.aborted && !this.#stopped) {
			const startedAt = this.#clock.now();
			let active = true;
			try {
				await this.#host.runScoped(signal, (ctx) => run(ctx, () => active && !signal.aborted && !this.#stopped));
			} catch (error) {
				if (!signal.aborted && !this.#stopped && this.#liveCtx !== undefined)
					reportError(errorLabel, error, this.#liveCtx);
			} finally {
				active = false;
			}
			if (signal.aborted || this.#stopped) return;
			onDrop();
			this.#onStateInput();
			if (this.#clock.now() - startedAt >= stableMs) attempt = 0;
			await sleepFixed(
				this.#clock,
				this.#t.reconnectRetryMs[Math.min(attempt++, this.#t.reconnectRetryMs.length - 1)]!,
				signal,
			);
		}
	}

	#deskState(): DeskState {
		const list = [...this.#sources.values()];
		if (this.#agents.kind === "no_hc" || list.some((s) => s.noHc)) return "no_hc";
		return this.#agents.kind !== "live" || list.some((s) => !s.ready) ? "starting" : "live";
	}

	#takeSyncInput(): SyncBatchInput {
		const open: SyncOpenInput[] = [];
		const openByKey = new Map<string, SourceQuestion>();
		const ended: SyncEndedInput[] = [];
		const synced: SyncedEnd[] = [];
		for (const s of this.#sources.values()) {
			const name = s.source.name;
			for (const q of s.openByQ.values()) {
				openByKey.set(`${name}\0${q.q}`, q);
				open.push({
					source: name,
					q: q.q,
					address: q.address,
					at: q.at as EpochMs,
					real: q.real !== false,
					lookup: q.lookup,
					parts: [...q.parts],
				});
			}
			for (const [q, e] of s.pendingEnded) {
				synced.push({ source: name, q, entry: e });
				ended.push({ source: name, q: e.q, how: e.how, by: e.by, answer: [...e.answer], at: e.at as EpochMs });
			}
		}
		return {
			state: this.#deskState(),
			open,
			openByKey,
			ended,
			synced,
			agents: this.#agents.kind === "live" ? this.#agents.agents : [],
			agentsTotal: this.#agents.kind === "live" ? this.#agents.total : 0,
		};
	}

	#trackPressRow(row: StoredPress): void {
		const prev = this.#openPresses.get(row.press);
		if (prev !== undefined && prev.rev >= row.rev) return;
		if (row.open) this.#openPresses.set(row.press, row);
		else if (prev === undefined) return;
		else this.#openPresses.delete(row.press);
		const src = this.#sources.get(row.source)?.source;
		if (src?.presses !== undefined) this.#notifyPresses(row.source, src);
	}

	#notifyPresses(sourceName: string, src: Source): void {
		src.presses?.(
			[...this.#openPresses.values()]
				.filter((p) => p.source === sourceName && p.open)
				.map((p): OpenPress => ({ q: p.q, address: p.address, sent: p.step === "sent" })),
		);
	}

	#onStateInput(): void {
		wakeAll(this.#stateWaiters);
		this.#view.bumpInput();
	}

	#ensureLoop(q: string): void {
		if (this.#stopped) return;
		if (this.#loops.has(q)) return void this.#rerunLoops.add(q);
		this.#ensureRunning();
		const run = runQuestionLoop(q, this.#host).finally(() => {
			if (this.#loops.get(q) === run) this.#loops.delete(q);
			if (!this.#stopped && this.#rerunLoops.delete(q)) this.#ensureLoop(q);
			else if (!this.#view.hasOpenPress()) this.#scheduleIdleCheck();
		});
		this.#loops.set(q, run);
	}

	#buildFacts(row: StoredPress, known: KnownQuestion | null, mem: LoopMem): Facts {
		const src = this.#sources.get(row.source);
		const pending = src?.pendingEnded.get(row.q);
		const stored = known?.ended?.how === "answered" ? { answer: known.ended.answer, by: known.ended.by } : undefined;
		const confirmed = pickConfirmed(stored, mem.receipt, pending?.how === "answered" ? pending : undefined);
		return {
			pi: this.#pi,
			deskState: this.#deskState(),
			open: confirmed === undefined ? src?.openByQ.get(row.q) : undefined,
			confirmed,
			unsure: known?.unsure === true && confirmed === undefined,
			sentLiveSince: mem.sentLiveSince,
			lastLook: mem.lastLook,
			sentLookRetryAt: mem.sentLookRetryAt,
			limits: this.#t,
		};
	}

	async #waitAction(q: string, sourceName: string, until: number | null, reason: WaitReason): Promise<void> {
		const stopSignal = this.#stopCtrl.signal;
		const src = this.#sources.get(sourceName);
		let answered = src?.pendingEnded.get(q)?.how === "answered";
		while (
			!(answered || (reason === "live" && this.#deskState() === "live")) &&
			!stopSignal.aborted &&
			!this.#stopped
		) {
			const remain = until === null ? null : until - this.#clock.now();
			if (remain !== null && remain <= 0) return;
			await new Promise<void>((resolve) => {
				const finish = () => {
					if (timer !== undefined) this.#clock.clearTimeout(timer);
					this.#stateWaiters.delete(onState);
					stopSignal.removeEventListener("abort", finish);
					resolve();
				};
				const onState = () => {
					if (src?.pendingEnded.get(q)?.how === "answered") answered = true;
					finish();
				};
				const timer = remain !== null ? this.#clock.setTimeout(finish, remain) : undefined;
				this.#stateWaiters.add(onState);
				stopSignal.addEventListener("abort", finish, { once: true });
			});
		}
	}

	#pruneMemory(now: number): void {
		const active = this.#view.prunePresses(now);
		for (const [q, calls] of this.#lastCallByQ)
			if (Math.max(calls.prepare, calls.send, calls.look) + this.#t.sourceGuardMs <= now)
				this.#lastCallByQ.delete(q);
		for (const [signIn, seq] of this.#privateCursor) {
			if (this.#holdsBySignIn.has(signIn)) continue;
			if (seq > this.#sharedSeq && !active.has(signIn)) this.#sharedSeq = seq;
			if (seq <= this.#sharedSeq) this.#privateCursor.delete(signIn);
		}
	}
}

function pickConfirmed(...sources: readonly (ConfirmedFact | undefined)[]): ConfirmedFact | undefined {
	const found = sources.filter((s) => s !== undefined);
	if (found.length === 0) return undefined;
	let by = found[0]!.by;
	for (const other of found) if (compareWords(found[0]!.answer, other.answer) === "same") by = mergeBy(by, other.by);
	return { answer: found[0]!.answer, by };
}
