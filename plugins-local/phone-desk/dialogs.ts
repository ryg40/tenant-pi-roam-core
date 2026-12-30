// Real dialog source backed by `tenant.hc-agents` and `tenant.hc-chat`, implementing `desk-design/receipts.md` version 5.

import {
	type Context,
	type Ctx,
	type FacetHost,
	isChordError,
	listOf,
	type PiRoamPrincipal,
	type Reference,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type HcAgentsWatchState, watchHcAgentsRef } from "./agents.ts";
import { type DeskClock, SYSTEM_CLOCK, sleepFixed } from "./delivery.ts";
import * as proto from "./dialog-protocol.ts";
import {
	type HcAgent,
	HcAgentsFollowed,
	HcChatAddress,
	HcChatDesk,
	HcChatFollowedThread,
	HcChatHead,
	type HcChatOutcome,
	type HcChatRequestAnswer,
	HcChatRow,
} from "./joints.ts";
import { phoneDeskPlugin } from "./plugin.ts";
import type { Looked, LookTarget, OpenPress, Prepared, Sent, Source, SourceSnapshot } from "./source.ts";
import { type KnownQuestion, Store } from "./store.ts";
import { type Answer, type Ended, originalWordsOf, type SourceQuestion, sameSourceQuestions } from "./wire.ts";

const MAX_THREADS = 12;
const LINGER_MS = 30_000;
const SENT_LINGER_MS = 10 * 60 * 1000;
const READY_CAP_MS = 10_000;
const PLACEHOLDER_WAIT_MS = 5_000;
const MAX_TEMP_LOOKS = 2;
const ACCEPTED_WAIT_MS = 1_000;
const SNAPSHOT_ROWS_MS = 2_000;
const MAX_REMEMBERED = 256;
const TRANSIENT_REASONS = new Set(["park_timeout", "busy", "locked", "reload_cycle"]);
export const GET_OPTS = { readyTimeout: 10_000 } as const;
const EMPTY_OPEN: readonly SourceQuestion[] = [];

/** Local wrapper exposing `HcChatFollowedThread`'s ordered `rows` as a watchable `listOf(HcChatRow)`. */
export const DialogThread = phoneDeskPlugin.local("dialog-thread", {
	version: 2,
	params: { address: HcChatAddress },
	members: { head: HcChatHead, rows: listOf(HcChatRow) },
});

export type ThreadSnap = { readonly head: HcChatHead; readonly rows: readonly HcChatRow[] };
export type ThreadEvent =
	| { readonly kind: "snap"; readonly snap: ThreadSnap; readonly cachedHead?: boolean }
	| { readonly kind: "unavailable" | "drop" };
export type LoadedState = { readonly shown: readonly KnownQuestion[]; readonly presses: readonly OpenPress[] };
export type DialogsOptions = { readonly backend?: DialogsBackend; readonly clock?: DeskClock };

/** Seam over Chord's `hc-agents`, `hc-chat`, and `Store` objects so tests can drive fake threads deterministically. */
export type DialogsBackend = {
	followAgents(onUpdate: (state: HcAgentsWatchState) => void, ctx: Ctx): Promise<void>;
	followThread(address: string, onEvent: (event: ThreadEvent) => void, signal: AbortSignal, ctx: Ctx): Promise<void>;
	readThreadOnce(address: string, ctx: Ctx): Promise<ThreadSnap>;
	answer(address: string, answer: HcChatRequestAnswer, ctx: Ctx): Promise<HcChatOutcome>;
	loadState?(ctx: Ctx): Promise<LoadedState>;
};

type TrackedQ = proto.QuestionRef & {
	lastOpen?: SourceQuestion;
	agent?: HcAgent;
	state: proto.QuestionState;
	emitted: boolean;
	stored: boolean;
	missingSince: number;
	sentAt?: number;
};

class ThreadSlot {
	readonly address: string;
	readonly abort = new AbortController();
	readonly waiters = new Set<() => void>();
	readonly placeholders = new Map<string, { readonly since: number; timer: unknown }>();
	readonly revs = new Map<string, number>();
	head?: HcChatHead;
	rows: readonly HcChatRow[] = [];
	failing = false;
	readyTimer?: unknown;
	betweenTimer?: unknown;
	open: readonly SourceQuestion[] = EMPTY_OPEN;
	ready: boolean;
	constructor(address: string, ready: boolean) {
		this.address = address;
		this.ready = ready;
	}
}

const mkTracked = (ref: proto.QuestionRef, state: proto.QuestionState, extra?: Partial<TrackedQ>): TrackedQ => ({
	...ref,
	state,
	emitted: false,
	stored: false,
	missingSince: 0,
	...extra,
});
const asTerminal = (q: SourceQuestion, tag: string): SourceQuestion => ({
	...q,
	kind: "terminal",
	waits: tag !== "standin",
	real: false,
	note: q.note || "Question waiting in terminal",
	version: `${tag}|${q.q}`,
});

/** Serves `DialogThread` when `host` is given and returns the real `hc-chat` dialog `Source`. */
export function createDialogsSource(host?: FacetHost<PiRoamPrincipal>, options: DialogsOptions = {}): Source {
	if (host !== undefined)
		host.serve(DialogThread, ({ address }, self) => {
			const t = self.get(HcChatFollowedThread, { address });
			return { head: t.head, rows: self.list("rows", t.rows).value };
		});
	return new DialogsSource(options);
}

class DialogsSource implements Source {
	readonly name = "dialogs";
	readonly timeouts = { prepareMs: 15_000, sendMs: 120_000, lookMs: 15_000 };

	readonly #backend: DialogsBackend;
	readonly #clock: DeskClock;
	readonly #agents = new Map<string, HcAgent>();
	readonly #slots = new Map<string, ThreadSlot>();
	readonly #questions = new Map<string, TrackedQ>();
	readonly #failed = new Set<string>();
	#openPresses: readonly OpenPress[] = [];
	#pressesFromDesk = false;
	#agentsState: HcAgentsWatchState["kind"] = "connecting";
	#followCtx?: Ctx;
	#told?: (now: SourceSnapshot) => void;
	#lastEmitted?: { readonly ready: boolean; readonly noHc: boolean; readonly open: readonly SourceQuestion[] };
	#expireTimer?: unknown;
	#reconciling = false;
	#reconcileAgain = false;
	#tempLookActive = 0;
	readonly #tempLookQueue: (() => void)[] = [];

	constructor(options: DialogsOptions) {
		this.#clock = options.clock ?? SYSTEM_CLOCK;
		this.#backend = options.backend ?? createChordBackend(this.#clock);
	}

	async follow(told: (now: SourceSnapshot) => void, ctx: Ctx): Promise<void> {
		this.#told = told;
		this.#followCtx = ctx;
		this.#agentsState = "connecting";
		this.#lastEmitted = undefined;
		this.#agents.clear();
		this.#emit();
		const signal = ctx.abortSignal ?? new AbortController().signal;
		try {
			if (this.#backend.loadState !== undefined && !(await this.#loadShown(signal, ctx))) return;
			await this.#backend.followAgents((state) => {
				if (signal.aborted) return;
				const prevState = this.#agentsState;
				const prev = state.kind === "live" ? new Map(this.#agents) : undefined;
				this.#agentsState = state.kind;
				let meta = false;
				if (state.kind === "live") {
					this.#agents.clear();
					for (const a of state.agents) {
						const k = a.address;
						if (a.group === "needs-you" && !this.#slots.has(k) && prev!.get(k)?.group !== "needs-you")
							this.#failed.delete(k);
						this.#agents.set(k, a);
					}
					for (const t of this.#questions.values()) {
						const a = t.state.kind === "ended" ? undefined : this.#agents.get(t.address);
						if (!a) continue;
						t.agent = a;
						const q = t.lastOpen;
						const from = a.title || a.program || this.#slots.get(t.address)?.head?.program || t.address;
						if (q && (q.from !== from || q.space !== a.space || q.quiet !== a.quiet)) {
							t.lastOpen = { ...q, from, space: a.space, quiet: a.quiet };
							meta = true;
						}
					}
				}
				const now = this.#clock.now();
				const changed = this.#reconcileSlots(now);
				if (state.kind !== "live") return this.#emit();
				const force = prevState !== "live" || changed || meta;
				const slots = [...this.#slots.values()];
				this.#refreshSlots(
					force ? slots : slots.filter((s) => !sameAgent(prev!.get(s.address), this.#agents.get(s.address))),
					force,
					now,
				);
			}, ctx);
		} finally {
			this.#expireTimer = this.#clear(this.#expireTimer);
			for (const address of [...this.#slots.keys()]) this.#closeSlot(address);
			for (const [q, t] of this.#questions) if (t.state.kind !== "ended") this.#questions.delete(q);
			this.#agents.clear();
			this.#failed.clear();
			this.#told = this.#followCtx = this.#lastEmitted = undefined;
		}
	}

	/** Updates live open presses for Rule 6 watch priority and 10 min `sent` linger. */
	presses(open: readonly OpenPress[]): void {
		this.#pressesFromDesk = true;
		this.#openPresses = open;
		if (this.#followCtx === undefined || this.#followCtx.abortSignal?.aborted || this.#agentsState !== "live") return;
		const now = this.#clock.now();
		if (this.#reconcileSlots(now)) this.#refreshSlots([...this.#slots.values()], true, now);
	}

	/** Marks ended questions committed in SQLite while keeping their ended state bounded in memory (rules 4 & 5). */
	stored(qs: readonly string[]): void {
		for (const q of qs) {
			const t = this.#questions.get(q);
			if (t?.state.kind === "ended" && t.emitted) t.stored = true;
		}
		const done = [...this.#questions.values()].filter((t) => t.state.kind === "ended" && t.stored);
		for (const t of done.slice(0, Math.max(0, done.length - MAX_REMEMBERED))) {
			const slot = this.#slots.get(t.address);
			const item = t.lookup.item;
			const has =
				slot &&
				item &&
				(proto.findQuestionRow(slot.rows, item) || slot.head?.requests.some((r) => r.item === item));
			if (!has) this.#questions.delete(t.q);
		}
	}

	async prepare(question: SourceQuestion, answers: readonly Answer[], _ctx: Ctx): Promise<Prepared> {
		const res = proto.checkDeliverableRequest(
			this.#slots.get(question.address)?.head,
			question,
			answers,
			question.version,
		);
		return res.kind === "ok" ? { kind: "ready" } : res;
	}

	async send(question: SourceQuestion, answers: readonly Answer[], version: string, ctx: Ctx): Promise<Sent> {
		const slot = this.#slots.get(question.address);
		const res = proto.checkDeliverableRequest(slot?.head, question, answers, version);
		if (res.kind !== "ok") return res;
		const sentWords = originalWordsOf(question.parts, answers);
		const cur = this.#questions.get(question.q);
		if (cur) cur.sentAt = this.#clock.now();
		const outcome = await this.#backend.answer(question.address, res.payload, ctx);
		// By keys (`call_...`), the engine refuses only before its first answer key: nothing was answered, and the owner can press again.
		if (outcome.result === "refused" && outcome.why === "bridge" && res.payload.request.startsWith("call_"))
			return { kind: "refused", why: "not_taken" };
		if (outcome.result !== "accepted") return proto.mapHcChatOutcome(outcome, undefined);
		if (outcome.way === "record" || outcome.way === "hook") {
			const at = this.#clock.now();
			const ended = { q: question.q, how: "answered" as const, by: "phone" as const, answer: sentWords, at };
			if (cur) this.#setState(cur, { kind: "ended", ended }, false);
			if (this.#slots.get(question.address) === slot) this.#refreshSlots([slot!], false, at);
			else this.#emit();
			return { kind: "taken", answer: sentWords, by: "phone" };
		}
		if (cur && cur.state.kind !== "ended")
			await this.#waitForSlot(slot!, ACCEPTED_WAIT_MS, ctx.abortSignal, () => cur.state.kind === "ended");
		return proto.mapHcChatOutcome(
			outcome,
			cur?.state.kind === "ended" && cur.state.ended.how === "answered" ? cur.state.ended : undefined,
		);
	}

	async look(target: LookTarget, ctx: Ctx): Promise<Looked> {
		const lookup = proto.parseLookup(target.lookup);
		if (lookup === undefined) return { kind: "unknown" };
		const who: proto.QuestionRef = { q: target.q, address: target.address, lookup };
		const slot = this.#slots.get(target.address);
		let snap: ThreadSnap;
		if (slot?.head && slot.head.link !== "connecting") {
			if (proto.isReadFailureHead(slot.head)) throw new Error(`phone-desk: thread read failed (${slot.head.link})`);
			if (needsRows(slot.head, slot.rows))
				await this.#waitForSlot(slot, SNAPSHOT_ROWS_MS, ctx.abortSignal, () => slot.rows.length > 0);
			if (!slot.head || proto.isReadFailureHead(slot.head)) throw new Error("phone-desk: thread read failed");
			snap = { head: slot.head, rows: slot.rows };
		} else {
			snap = await this.#runTempRead(target.address, ctx);
			if (proto.isReadFailureHead(snap.head)) throw new Error(`phone-desk: thread read failed (${snap.head.link})`);
		}
		const now = this.#clock.now();
		const cur = this.#questions.get(target.q);
		const next = proto.stepQuestion(cur?.state, who, snap.head, snap.rows, now);
		if (cur) {
			this.#setState(cur, next, true);
			if (next.kind === "ended" && this.#reconcileSlots(now)) this.#emit();
		} else if (next.kind === "between" || next.kind === "ended") {
			const emitAns = next.kind === "ended" && next.ended.how === "answered";
			this.#questions.set(who.q, mkTracked(who, next, { emitted: !emitAns, stored: !emitAns }));
			if (emitAns) this.#emit();
		}
		return proto.lookedOfState(target.q, next);
	}

	async #loadShown(signal: AbortSignal, ctx: Ctx): Promise<boolean> {
		while (!signal.aborted) {
			try {
				const loaded = await this.#backend.loadState!(ctx);
				if (signal.aborted) return false;
				if (!this.#pressesFromDesk) this.#openPresses = loaded.presses;
				for (const r of loaded.shown) {
					if (r.source !== this.name || r.ended !== null || this.#questions.has(r.q)) continue;
					const lk = proto.parseLookup(r.lookup);
					if (!lk) continue;
					this.#questions.set(
						r.q,
						mkTracked(
							{ q: r.q, address: r.address, lookup: lk },
							{ kind: "unknown" },
							{
								...(r.unsure ? { sentAt: -1 } : {}),
								lastOpen: {
									q: r.q,
									kind: "terminal",
									address: r.address,
									from: r.address,
									space: "",
									at: r.seenAt,
									quiet: true,
									open: true,
									waits: true,
									real: false,
									note: "Question waiting in terminal",
									version: `restored|${r.q}`,
									lookup: r.lookup,
									parts: r.parts,
								},
							},
						),
					);
				}
				return true;
			} catch (error) {
				if (isAbsentError(error)) return true;
				if (!signal.aborted) await sleepFixed(this.#clock, 1_000, signal);
			}
		}
		return false;
	}

	#clear(id: unknown): undefined {
		if (id !== undefined) this.#clock.clearTimeout(id);
		return undefined;
	}
	#hasOpenPressAt = (a: string) =>
		this.#openPresses.some((p) => p.address === a || this.#questions.get(p.q)?.address === a);
	#inNeedsYou = (a: string) => this.#agentsState === "live" && this.#agents.get(a)?.group === "needs-you";

	#setState(t: TrackedQ, next: proto.QuestionState, emitNow: boolean): void {
		const upgraded = next.kind === "ended" && (t.state.kind !== "ended" || t.state.ended.how !== next.ended.how);
		t.state = next;
		if (next.kind === "ended") t.agent = undefined;
		this.#questions.delete(t.q);
		this.#questions.set(t.q, t);
		if (upgraded) {
			t.emitted = t.stored = false;
			if (emitNow) this.#emit();
		}
	}

	#reconcileSlots(now: number): boolean {
		if (this.#reconciling) {
			this.#reconcileAgain = true;
			return false;
		}
		this.#reconciling = true;
		let changed = false;
		try {
			while (true) {
				this.#reconcileAgain = false;
				changed = this.#reconcilePass(now) || changed;
				if (!this.#reconcileAgain) return changed;
			}
		} finally {
			this.#reconciling = false;
		}
	}

	#reconcilePass(now: number): boolean {
		this.#expireTimer = this.#clear(this.#expireTimer);
		if (this.#agentsState !== "live") return false;
		let changed = false;
		let nextDeadline: number | undefined;
		const wanted = new Map<string, number>();
		for (const t of this.#questions.values()) {
			if (
				t.state.kind !== "ended" &&
				(t.sentAt === -1 || (t.sentAt === undefined && this.#openPresses.some((p) => p.q === t.q && p.sent)))
			)
				t.sentAt = now;
			if (t.state.kind === "ended" || this.#inNeedsYou(t.address)) {
				t.missingSince = 0;
				continue;
			}
			if (t.missingSince === 0) {
				t.missingSince = now;
				changed = true;
			}
			const deadline = Math.max(t.missingSince + LINGER_MS, t.sentAt !== undefined ? t.sentAt + SENT_LINGER_MS : 0);
			if (now >= deadline) {
				t.missingSince = 0;
				t.agent = undefined;
				t.state = { kind: "ended", ended: { q: t.q, how: "gone", by: "", answer: [], at: now } };
				t.emitted = t.stored = false;
				changed = true;
				continue;
			}
			nextDeadline = Math.min(nextDeadline ?? Infinity, deadline);
			if ((wanted.get(t.address) ?? Infinity) > t.missingSince) wanted.set(t.address, t.missingSince);
		}
		if (nextDeadline !== undefined) {
			this.#expireTimer = this.#clock.setTimeout(
				() => {
					this.#expireTimer = undefined;
					if (!this.#followCtx || this.#followCtx.abortSignal?.aborted) return;
					const tNow = this.#clock.now();
					const expired = this.#reconcileSlots(tNow);
					this.#refreshSlots([...this.#slots.values()], expired, tNow);
				},
				Math.max(0, nextDeadline - now),
			);
		}
		for (const a of this.#agents.values()) if (a.group === "needs-you") wanted.set(a.address, a.since ?? 0);
		for (const a of this.#failed) if (!wanted.has(a)) this.#failed.delete(a);
		const tier = (a: string) =>
			this.#hasOpenPressAt(a)
				? 0
				: (this.#failed.has(a) ? 3 : 0) + (this.#slots.has(a) ? 1 : this.#inNeedsYou(a) ? 2 : 3);
		const chosen = new Set(
			[...wanted.keys()]
				.sort((a, b) => tier(a) - tier(b) || wanted.get(a)! - wanted.get(b)! || compareStr(a, b))
				.slice(0, MAX_THREADS),
		);
		for (const a of [...this.#slots.keys()])
			if (!chosen.has(a)) {
				this.#closeSlot(a);
				changed = true;
			}
		for (const a of chosen)
			if (!this.#slots.has(a)) {
				this.#openSlot(a);
				changed = true;
			}
		return changed;
	}

	#openSlot(address: string): void {
		const slotCtx = this.#followCtx;
		if (!slotCtx || slotCtx.abortSignal?.aborted) return;
		const slot = new ThreadSlot(address, !this.#inNeedsYou(address) || this.#failed.has(address));
		const finishSlot = (changed: boolean, now: number, fresh = false) =>
			this.#refreshSlots(this.#slots.get(address) === slot ? [slot] : [], changed, now, fresh);
		// Rule 7: 10 s cap starts once at first failure and ends only on a good read; `unavailable` is a failure.
		const startFail = () => {
			if (slot.failing) return;
			slot.failing = true;
			slot.readyTimer = this.#clock.setTimeout(() => {
				slot.readyTimer = undefined;
				if (this.#slots.get(address) !== slot) return;
				this.#failed.add(address);
				const now = this.#clock.now();
				if (this.#agentsState === "live") finishSlot(this.#reconcileSlots(now), now);
			}, READY_CAP_MS);
		};
		startFail();
		this.#slots.set(address, slot);
		this.#computeSlot(slot, this.#clock.now(), false);
		const signal = slotCtx.abortSignal
			? AbortSignal.any([slotCtx.abortSignal, slot.abort.signal])
			: slot.abort.signal;
		const onEvent = (event: ThreadEvent): void => {
			if (signal.aborted || this.#slots.get(address) !== slot) return;
			const snap = event.kind === "snap" ? event.snap : undefined;
			if (!snap) slot.revs.clear();
			slot.head = snap?.head;
			slot.rows = snap?.rows ?? [];
			const now = this.#clock.now();
			let changed = false;
			if (snap && !proto.isReadFailureHead(snap.head)) {
				slot.failing = false;
				slot.readyTimer = this.#clear(slot.readyTimer);
				const refused = snap.head.link === "refused";
				if (refused) this.#failed.add(address);
				else this.#failed.delete(address);
				changed = refused && this.#reconcileSlots(now);
			} else startFail();
			finishSlot(changed, now, event.kind === "snap" && !event.cachedHead);
			for (const wake of [...slot.waiters]) wake();
		};
		void this.#backend.followThread(address, onEvent, signal, slotCtx).catch(() => onEvent({ kind: "drop" }));
	}

	#closeSlot(address: string): void {
		const slot = this.#slots.get(address);
		if (!slot) return;
		this.#slots.delete(address);
		slot.abort.abort();
		this.#clear(slot.readyTimer);
		this.#clear(slot.betweenTimer);
		for (const ph of slot.placeholders.values()) this.#clear(ph.timer);
		slot.placeholders.clear();
		for (const wake of [...slot.waiters]) wake();
	}

	#refreshSlots(slots: readonly ThreadSlot[], forceEmit: boolean, now: number, fresh = false): void {
		let dirty = forceEmit;
		let reconcile = false;
		// Rule 8: compute every changed slot before combining flags (no `||=` short-circuit).
		for (const slot of slots) {
			const res = this.#computeSlot(slot, now, fresh);
			if (res.changed) dirty = true;
			if (res.reconcile) reconcile = true;
		}
		if (reconcile && this.#reconcileSlots(now)) dirty = true;
		if (dirty) this.#emit();
	}

	#computeSlot(slot: ThreadSlot, now: number, fresh: boolean) {
		const { address, head } = slot;
		const unreadable = head === undefined || proto.isReadFailureHead(head);
		const ready = !this.#inNeedsYou(address) || slot.readyTimer === undefined || this.#failed.has(address);
		slot.betweenTimer = this.#clear(slot.betweenTimer);
		const kick = () => this.#slots.get(address) === slot && this.#refreshSlots([slot], false, this.#clock.now());
		let reconcile = false;
		const freshQ = fresh && head?.link === "live" && head.requests.length ? new Set<string>() : undefined;
		if (!unreadable) {
			const liveAgent = this.#agents.get(address);
			const activePh = new Set<string>();
			if (head.link === "live") {
				for (const req of head.requests) {
					if (req.kind === "question" && !proto.hasChoices(req)) {
						const key = req.item || req.id;
						activePh.add(key);
						const ph = slot.placeholders.get(key) ?? {
							since: now,
							timer: this.#clock.setTimeout(kick, PLACEHOLDER_WAIT_MS),
						};
						slot.placeholders.set(key, ph);
						if (now - ph.since < PLACEHOLDER_WAIT_MS) continue;
					}
					const q = proto.dialogQuestionId(address, head.terminal, head.session, req);
					const prev = this.#questions.get(q);
					const ps = prev?.state;
					const standIn = proto.isStandIn(req);
					if (ps?.kind === "ended" && (ps.ended.how === "answered" || standIn)) continue;
					if (!standIn) {
						if (freshQ && slot.revs.get(q) !== req.rev) freshQ.add(q);
						slot.revs.set(q, req.rev);
					}
					const agent = liveAgent ?? (ps?.kind === "ended" ? undefined : prev?.agent);
					const lookup = prev?.lookup ?? proto.lookupOfRequest(head, req);
					const rowAt = lookup.kind === "question" ? proto.findQuestionRow(slot.rows, lookup.item)?.at : undefined;
					const lo = prev?.lastOpen;
					const at = (lo && !lo.version.startsWith("restored|") ? lo.at : rowAt) ?? agent?.since ?? lo?.at ?? now;
					const lastOpen = proto.buildQuestionObject(address, q, head, req, agent, at);
					if (prev) {
						prev.lastOpen = lastOpen;
						prev.agent = agent;
					} else {
						const kind = standIn ? "standin" : "open";
						this.#questions.set(q, mkTracked({ q, address, lookup }, { kind }, { lastOpen, agent }));
					}
				}
			}
			for (const [k, ph] of [...slot.placeholders])
				if (!activePh.has(k)) {
					this.#clear(ph.timer);
					slot.placeholders.delete(k);
				}
		}
		const nextOpen: SourceQuestion[] = [];
		let earliest: number | undefined;
		let hasUnemitted = false;
		for (const t of this.#questions.values()) {
			if (t.address !== address || !t.lastOpen) continue;
			const prev = t.state;
			const next = proto.stepQuestion(prev, t, head, slot.rows, now);
			const liveOpen = next.kind === "open" && !unreadable;
			if (next.kind === "ended" && (prev.kind !== "ended" || prev.ended.how !== next.ended.how)) {
				t.emitted = t.stored = false;
				t.agent = undefined;
				reconcile = true;
			} else if (
				liveOpen &&
				(prev.kind === "ended" || (t.missingSince > 0 ? !!freshQ?.has(t.q) : !this.#inNeedsYou(address)))
			) {
				if (t.missingSince > 0) t.missingSince = now;
				reconcile = true;
			}
			if (!liveOpen && !unreadable) slot.revs.delete(t.q);
			t.state = next;
			if (next.kind === "ended") hasUnemitted ||= !t.emitted;
			else if (liveOpen) nextOpen.push(t.lastOpen);
			else {
				nextOpen.push(asTerminal(t.lastOpen, unreadable ? "lost" : next.kind));
				if (!unreadable && next.kind === "between")
					earliest = Math.min(earliest ?? Infinity, next.since + proto.BETWEEN_MS);
			}
		}
		if (earliest !== undefined) slot.betweenTimer = this.#clock.setTimeout(kick, Math.max(0, earliest - now));
		const open = nextOpen.length === 0 ? EMPTY_OPEN : nextOpen;
		const changed = ready !== slot.ready || hasUnemitted || !sameSourceQuestions(slot.open, open);
		slot.ready = ready;
		slot.open = open;
		return { changed, reconcile };
	}

	#emit(): void {
		if (!this.#told) return;
		const live = this.#agentsState === "live";
		let ready = live;
		const noHc = this.#agentsState === "no_hc";
		const collected: SourceQuestion[] = [];
		const ended: Ended[] = [];
		const emitted: TrackedQ[] = [];
		if (live) {
			for (const slot of this.#slots.values()) {
				ready &&= slot.ready;
				collected.push(...slot.open);
			}
		}
		for (const t of this.#questions.values()) {
			if (t.state.kind === "ended" && !t.emitted) {
				ended.push(t.state.ended);
				emitted.push(t);
			} else if (t.state.kind !== "ended" && live && !this.#slots.has(t.address) && t.lastOpen)
				collected.push(asTerminal(t.lastOpen, "lost"));
		}
		if (live) collected.sort((a, b) => a.at - b.at || compareStr(a.q, b.q));
		const open = collected.length === 0 ? EMPTY_OPEN : collected;
		const prev = this.#lastEmitted;
		if (ended.length === 0 && prev?.ready === ready && prev.noHc === noHc && sameSourceQuestions(prev.open, open))
			return;
		for (const t of emitted) t.emitted = true;
		this.#lastEmitted = { ready, noHc, open };
		this.#told({ ready, open, ended, noHc });
	}

	async #runTempRead(address: string, ctx: Ctx): Promise<ThreadSnap> {
		const signal = ctx.abortSignal;
		if (signal?.aborted) throw abortErr(signal);
		if (this.#tempLookActive >= MAX_TEMP_LOOKS) {
			await new Promise<void>((resolve, reject) => {
				const onAbort = () => {
					const idx = this.#tempLookQueue.indexOf(grant);
					if (idx >= 0) this.#tempLookQueue.splice(idx, 1);
					reject(abortErr(signal));
				};
				const grant = () => {
					signal?.removeEventListener("abort", onAbort);
					resolve();
				};
				this.#tempLookQueue.push(grant);
				signal?.addEventListener("abort", onAbort, { once: true });
			});
		}
		this.#tempLookActive++;
		try {
			return await this.#backend.readThreadOnce(address, ctx);
		} finally {
			this.#tempLookActive = Math.max(0, this.#tempLookActive - 1);
			this.#tempLookQueue.shift()?.();
		}
	}

	#waitForSlot(slot: ThreadSlot, ms: number, signal: AbortSignal | undefined, done: () => boolean): Promise<void> {
		const combined = signal ? AbortSignal.any([signal, slot.abort.signal]) : slot.abort.signal;
		if (done() || combined.aborted) return Promise.resolve();
		return new Promise<void>((resolve) => {
			const finish = () => {
				this.#clear(timer);
				slot.waiters.delete(check);
				combined.removeEventListener("abort", finish);
				resolve();
			};
			const check = () => done() && finish();
			const timer = this.#clock.setTimeout(finish, ms);
			slot.waiters.add(check);
			combined.addEventListener("abort", finish, { once: true });
		});
	}
}

/** Acquires and watches an object again and again until `signal` aborts. */
export async function retryWatch<T extends { release(): void }>(
	clock: DeskClock,
	signal: AbortSignal,
	acquire: () => Promise<T>,
	watch: (ref: T) => Promise<void>,
	onReset: (kind: "absent" | "drop") => void,
): Promise<void> {
	while (!signal.aborted) {
		let ref: T | undefined;
		let absent = false;
		try {
			ref = await acquire();
			if (!signal.aborted) await watch(ref);
		} catch (error) {
			absent = ref === undefined && isAbsentError(error);
		} finally {
			ref?.release();
		}
		if (signal.aborted) return;
		onReset(absent ? "absent" : "drop");
		await sleepFixed(clock, absent ? 5_000 : 1_000, signal);
	}
}

/** Runs `fn` with an acquired object and releases it. */
export async function withRef<R extends { release(): void }, T>(
	acquire: Promise<R>,
	fn: (ref: R) => Promise<T>,
): Promise<T> {
	const ref = await acquire;
	try {
		return await fn(ref);
	} finally {
		ref.release();
	}
}

function createChordBackend(clock: DeskClock): DialogsBackend {
	return {
		followAgents: (onUpdate, ctx) =>
			retryWatch(
				clock,
				ctx.abortSignal ?? new AbortController().signal,
				() => ctx.get(HcAgentsFollowed, {}, GET_OPTS),
				(ref) => watchHcAgentsRef(ref, onUpdate, ctx),
				(k) => onUpdate({ kind: k === "absent" ? "absent" : "connecting" }),
			),
		followThread: (address, onEvent, signal, ctx) =>
			retryWatch(
				clock,
				signal,
				() => abortable(ctx.get(DialogThread, { address }, GET_OPTS), signal, (ref) => ref.release()),
				(ref) =>
					watchThread(ref, withAbortSignal(signal, ctx), (snap, cachedHead) =>
						onEvent({ kind: "snap", snap, cachedHead }),
					),
				(k) => onEvent({ kind: k === "absent" ? "unavailable" : "drop" }),
			),
		readThreadOnce: (address, ctx) =>
			withRef(ctx.get(DialogThread, { address }, GET_OPTS), async (ref) => {
				let latest!: ThreadSnap;
				let timer: unknown;
				try {
					await watchThread(ref, ctx, (snap, _cachedHead, finish) => {
						latest = snap;
						if (needsRows(snap.head, snap.rows)) timer ??= clock.setTimeout(finish, SNAPSHOT_ROWS_MS);
						else {
							clock.clearTimeout(timer);
							timer = undefined;
							if (snap.head.link !== "connecting") finish();
						}
					});
					return latest;
				} finally {
					clock.clearTimeout(timer);
				}
			}),
		answer: (address, answer, ctx) =>
			withRef(ctx.get(HcChatDesk, {}, GET_OPTS), (d) => d.answer({ address, answer }, ctx)),
		loadState: (ctx) =>
			withRef(ctx.get(Store, {}, GET_OPTS), async (s) => {
				const [shown, open] = await Promise.all([s.shown(ctx), s.open(ctx)]);
				const presses = open.flatMap((p) =>
					p.source === "dialogs" ? [{ q: p.q, address: p.address, sent: p.step === "sent" }] : [],
				);
				return { shown, presses };
			}),
	};
}

const abortErr = (signal: AbortSignal | undefined): unknown => signal?.reason ?? new Error("thread read aborted");

/** Rule 8: attaches a receiver to `pending` before abort can fire and stops any late watch value. */
export function abortable<T>(
	pending: Promise<T>,
	signal: AbortSignal | undefined,
	onLate?: (v: T) => void,
): Promise<T> {
	if (!signal) return pending;
	return new Promise<T>((resolve, reject) => {
		let done = false;
		const end = (fn: () => void) => {
			if (done) return;
			done = true;
			signal.removeEventListener("abort", onAbort);
			fn();
		};
		const onAbort = () => end(() => reject(abortErr(signal)));
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort, { once: true });
		pending.then(
			(v) => (done ? onLate?.(v) : end(() => resolve(v))),
			(e) => end(() => reject(e)),
		);
	});
}

/** Gives each state of one thread until `ctx` aborts, or throws when the watch ends. */
export async function watchThread(
	ref: Reference<typeof DialogThread>,
	ctx: Context,
	onSnap: (snap: ThreadSnap, cached: boolean, finish: () => void) => void,
): Promise<void> {
	const signal = ctx.abortSignal;
	if (signal?.aborted) throw abortErr(signal);
	let headW: Awaited<ReturnType<typeof ref.head.watch>> | undefined;
	let rowsW: Awaited<ReturnType<typeof ref.rows.watch>> | undefined;
	const stop = (w: { stop(): Promise<unknown> }): void => void w.stop().catch(() => {});
	try {
		headW = await abortable(ref.head.watch(ctx), signal, stop);
		rowsW = await abortable(ref.rows.watch(ctx), signal, stop);
		let snap: ThreadSnap = { head: headW.value, rows: rowsW.value.rows };
		const { promise, resolve, reject } = Promise.withResolvers<void>();
		let closed = false;
		const done = (err?: unknown) => {
			if (closed) return;
			closed = true;
			signal?.removeEventListener("abort", onAbort);
			if (err === undefined) resolve();
			else reject(err);
		};
		const onAbort = () => done(abortErr(signal));
		const push = (cached: boolean) => !closed && !signal?.aborted && onSnap(snap, cached, () => done());
		signal?.addEventListener("abort", onAbort, { once: true });
		push(true);
		if (!closed) {
			const end = () => done(new Error("thread watch ended"));
			headW.start(async (c) => {
				if (c.kind !== "value") return end();
				snap = { ...snap, head: c.value };
				push(false);
			});
			rowsW.start(async (c) => {
				if (c.kind !== "value") return end();
				snap = { ...snap, rows: c.value.rows };
				push(true);
			});
		}
		await promise;
	} finally {
		await Promise.allSettled([headW?.stop(), rowsW?.stop()]);
	}
}

const needsRows = (head: HcChatHead, rows: readonly HcChatRow[]): boolean =>
	head.link === "live" && head.turn >= 0 && rows.length === 0;
const sameAgent = (a: HcAgent | undefined, b: HcAgent | undefined): boolean =>
	a === b ||
	(a !== undefined &&
		b !== undefined &&
		a.title === b.title &&
		a.program === b.program &&
		a.space === b.space &&
		a.quiet === b.quiet &&
		a.since === b.since);
const compareStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const isAbsentError = (error: unknown): boolean =>
	isChordError(error) &&
	(error.code === "gone" ||
		error.code === "contract_mismatch" ||
		(error.code === "unavailable" && !TRANSIENT_REASONS.has(error.reason ?? "")));
