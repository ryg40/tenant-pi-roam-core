// The chats for the phone: which chats and which rows are followed, who waits for a change, and the way of each text and
// stop to the agent, one time only.

import { randomBytes } from "node:crypto";
import { type Context, type Ctx, type EpochMs, reportError } from "@earendil-works/pi-roam/v1";
import { actWordOf, type ChatActStore, type StoredAct } from "./chat-acts.ts";
import { RowLog } from "./chat-rows.ts";
import type { ChatSource, ListSnap } from "./chat-source.ts";
import {
	ACT_KEEP_MS,
	ACT_SHOW_MS,
	ACTS_OPEN_MAX,
	ACTS_PER_MINUTE,
	type ActBody,
	type ActWord,
	actHash,
	CHATS_MAX,
	type ChatEntry,
	type ChatHeadWord,
	type ChatQuery,
	type ChatsState,
	type ChatsWord,
	type ChatWord,
	headWordOf,
} from "./chat-wire.ts";
import { type DeskClock, SYSTEM_CLOCK, sleepFixed } from "./delivery.ts";
import type { HcChatHead, HcChatListed, HcChatOutcome } from "./joints.ts";
import { sameJson, WIRE_VERSION } from "./wire.ts";

/** How long a list or a chat is followed after the last request for it. */
const LINGER_MS = 60_000;
/** The most chats that are followed at one time: each one is a child program. */
const THREADS_MAX = 6;
/** How long a first request waits for the first look at a chat or at the list. */
const FIRST_LOOK_MS = 4_000;
/** Changes that come together go out together. */
const GATHER_MS = 150;
/** How long an act tries to reach a chat that is not live yet. */
const TRY_MS: Readonly<Record<StoredAct["kind"], number>> = { send: 30_000, stop: 10_000 };
/** The age at which an act goes to no agent any more, whatever held it up: a late one meets another moment. */
const END_MS: Readonly<Record<StoredAct["kind"], number>> = { send: 120_000, stop: 10_000 };
const RETRY_MS = 500;
/** How long the chat may take to show a text whose receipt got lost. */
const PROOF_MS = 10_000;
const MINUTE_MS = 60_000;
const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000;

/** The words of a refusal that can pass: nothing went to the agent, and the next moment can take it. */
const PASSING = new Set(["waits", "not_live"]);

/** The head of a chat before the first look at it. */
const NO_HEAD: ChatHeadWord = {
	link: "connecting",
	problem: "",
	program: "",
	model: "",
	session: "",
	turn: -1,
	coreTurn: -1,
	write: "unknown",
	state: "unknown",
	waitsFor: "",
	note: "",
	guessed: false,
	confirmed: false,
	earlierTurns: 0,
	asks: [],
};

export type ChatsOptions = {
	readonly store: ChatActStore;
	readonly source: ChatSource;
	readonly pi: (ctx: Context) => Promise<string>;
	readonly runScoped: <T>(signal: AbortSignal, fn: (ctx: Ctx) => Promise<T>) => Promise<T>;
	readonly clock?: DeskClock;
};

/** Something that is followed while somebody asks for it. */
type Followed = {
	readonly stop: AbortController;
	readonly waiters: Set<() => void>;
	users: number;
	usedAt: number;
	/** Ends it when nobody asks again. */
	timer: unknown;
};
type ThreadSlot = Followed & {
	readonly address: string;
	/** Another one for each slot: the rows of an earlier slot had other numbers. */
	readonly id: number;
	readonly log: RowLog;
	head: HcChatHead | undefined;
	absent: boolean;
	headSeq: number;
};
type ListSlot = Followed & { state: ChatsState; readAt: number; chats: readonly ChatEntry[]; seq: number };

/** Follows the chats that the phones ask for, and brings their texts and stops to the agents. */
export class PhoneChats {
	readonly #o: ChatsOptions;
	readonly #clock: DeskClock;
	readonly #boot = randomBytes(3).toString("hex");
	readonly #stop = new AbortController();
	readonly #ready = Promise.withResolvers<void>();
	readonly #threads = new Map<string, ThreadSlot>();
	/** The acts that wait or were settled lately, by their ID. */
	readonly #acts = new Map<string, StoredAct>();
	/** Counts the changes of the acts of each sign-in. */
	readonly #actSeqs = new Map<string, number>();
	readonly #actWaiters = new Map<string, Set<() => void>>();
	readonly #holds = new Map<string, Set<() => void>>();
	/** The new acts that the store does not have yet, with their sign-in: they count as open. */
	readonly #coming = new Map<string, string>();
	/** The times of the new acts of each sign-in in the last minute. */
	readonly #pace = new Map<string, number[]>();
	/** The last text on its way to each chat: the next one waits for it. */
	readonly #lanes = new Map<string, Promise<void>>();
	#list: ListSlot | undefined;
	#count = 0;
	#pi = "";
	#ctx: Context | undefined;

	constructor(options: ChatsOptions) {
		this.#o = options;
		this.#clock = options.clock ?? SYSTEM_CLOCK;
		this.#ready.promise.catch(() => {});
	}

	/** Takes up the stored acts, and runs until `ctx` ends. */
	async start(ctx: Context): Promise<void> {
		this.#ctx = ctx;
		const over = Promise.withResolvers<void>();
		ctx.abortSignal?.addEventListener("abort", () => over.resolve(), { once: true });
		let timer: unknown;
		try {
			this.#pi = await this.#o.pi(ctx);
			const now = this.#clock.now();
			await this.#o.store.prune({ before: (now - ACT_KEEP_MS) as EpochMs }, ctx);
			const rows = await this.#o.store.recent({ since: (now - ACT_SHOW_MS) as EpochMs }, ctx);
			for (const row of rows) this.#acts.set(row.act, row);
			for (const row of rows.filter((each) => each.open).sort((a, b) => a.takenAt - b.takenAt)) {
				// The server ended before the answer: the agent can have it.
				if (row.step === "sent") void this.#settle(row, "unsure", "restart");
				else this.#deliver(row);
			}
			this.#ready.resolve();
			timer = this.#clock.setInterval(() => {
				const before = (this.#clock.now() - ACT_KEEP_MS) as EpochMs;
				this.#o.store.prune({ before }, ctx).catch((error) => this.#report("pruning old acts", error));
			}, PRUNE_EVERY_MS);
			if (!ctx.abortSignal?.aborted) await over.promise;
		} catch (error) {
			this.#ready.reject(error);
			if (!ctx.abortSignal?.aborted) throw error;
		} finally {
			this.#clock.clearInterval(timer);
			this.#stop.abort();
			for (const slot of [...this.#threads.values(), ...(this.#list ? [this.#list] : [])]) this.#end(slot);
			for (const holds of this.#holds.values()) for (const wake of [...holds]) wake();
		}
	}

	/** The list of chats, once it differs from `since` or `holdSeconds` are over. */
	async list(signIn: string, since: string, holdSeconds: number, maxHolds: number, ctx: Context): Promise<ChatsWord> {
		await this.#ready.promise;
		const slot = this.#openList();
		slot.users++;
		try {
			const cursor = () => `${this.#boot}.${slot.seq}.${this.#actSeqs.get(signIn) ?? 0}`;
			if (since === "") await this.#until(slot, FIRST_LOOK_MS, ctx, () => slot.state !== "starting");
			else await this.#hold(signIn, slot, holdSeconds, maxHolds, ctx, () => cursor() !== since);
			return {
				v: WIRE_VERSION,
				pi: this.#pi,
				cursor: cursor(),
				at: this.#clock.now(),
				state: slot.state,
				readAt: slot.readAt,
				chats: slot.chats,
				acts: this.#actsOf(signIn),
			};
		} finally {
			this.#leave(slot);
		}
	}

	/** One chat: its newest rows, what changed after `since`, or a page of older rows. `undefined`: too many are open. */
	async chat(
		signIn: string,
		query: ChatQuery,
		holdSeconds: number,
		maxHolds: number,
		ctx: Context,
	): Promise<ChatWord | undefined> {
		await this.#ready.promise;
		const slot = this.#openThread(query.address);
		if (slot === undefined) return undefined;
		slot.users++;
		try {
			const run = () => `${this.#boot}-${slot.id}-${slot.log.run}`;
			const cursorAt = (seq: number) => `${run()}.${seq}.${slot.headSeq}.${this.#actSeqs.get(signIn) ?? 0}`;
			const isKnown = query.since.startsWith(`${run()}.`);
			if (query.older === undefined) {
				if (isKnown)
					await this.#hold(signIn, slot, holdSeconds, maxHolds, ctx, () => cursorAt(slot.log.seq) !== query.since);
				else await this.#until(slot, FIRST_LOOK_MS, ctx, () => isLooked(slot));
			}
			const base = {
				v: WIRE_VERSION,
				pi: this.#pi,
				address: query.address,
				at: this.#clock.now(),
				run: run(),
				head: slot.absent
					? { ...NO_HEAD, link: "no_chat" as const }
					: slot.head
						? headWordOf(slot.address, slot.head)
						: NO_HEAD,
				acts: this.#actsOf(signIn, query.address),
			};
			if (query.older?.run === run()) {
				const page = slot.log.page(query.limit, query.older.before);
				// The cursor of the phone stays: this page says nothing of what changed meanwhile.
				return { ...base, kind: "older", cursor: query.since, ...page, gone: [] };
			}
			const seq = query.since.startsWith(`${run()}.`) ? Number(query.since.split(".")[1]) : Number.NaN;
			const change = Number.isSafeInteger(seq) ? slot.log.since(seq) : undefined;
			if (change !== undefined) {
				const { rows, gone } = change;
				return { ...base, kind: "change", cursor: cursorAt(change.seq), rows, gone, more: false };
			}
			return { ...base, kind: "reset", cursor: cursorAt(slot.log.seq), ...slot.log.page(query.limit), gone: [] };
		} finally {
			this.#leave(slot);
		}
	}

	/** Takes an act, stored before this answers. A repeat gets the present word on the first one. `undefined`: too many. */
	async act(body: ActBody, signIn: string, ctx: Context): Promise<ActWord | undefined> {
		await this.#ready.promise;
		const now = this.#clock.now() as EpochMs;
		const hash = actHash(body);
		const known = await this.#o.store.get({ act: body.act }, ctx);
		// A repeat that comes while the first one is being stored takes no second place.
		const isNew = known === null && !this.#coming.has(body.act) && !this.#acts.has(body.act);
		if (isNew) {
			if (!this.#isInPace(signIn, now)) return undefined;
			this.#coming.set(body.act, signIn);
		}
		try {
			return await this.#take(body, signIn, hash, now, ctx);
		} finally {
			if (isNew) this.#coming.delete(body.act);
		}
	}

	async #take(body: ActBody, signIn: string, hash: string, now: EpochMs, ctx: Context): Promise<ActWord> {
		const isOther = body.pi !== this.#pi;
		const taken = await this.#o.store.take(
			{
				act: body.act,
				signIn,
				hash,
				address: body.address,
				session: body.session,
				text: isOther ? "" : body.text,
				turn: body.turn,
				coreTurn: body.coreTurn,
				open: !isOther,
				why: isOther ? "other_pi" : "",
				reason: "",
				at: now,
				takenAt: now,
				sentAt: 0 as EpochMs,
				sentTurn: -1,
				kind: body.kind,
				step: isOther ? "final" : "written",
				state: isOther ? "refused" : "taken",
			},
			ctx,
		);
		if (taken.kind === "conflict") {
			// Not "refused": the act of this name can be the same one, from an earlier sign-in of this phone.
			const { act, kind, address } = body;
			return { v: WIRE_VERSION, act, kind, address, state: "unsure", why: "name_used", reason: "", at: now };
		}
		if (taken.kind === "created") {
			this.#show(taken.row);
			if (taken.row.open) this.#deliver(taken.row);
		}
		return actWordOf(this.#acts.get(body.act) ?? taken.row);
	}

	// The way of an act

	#deliver(row: StoredAct): void {
		// A stop does not wait for a text that is on its way. Texts keep their order.
		const lane = `${row.kind}\0${row.address}`;
		const run = (this.#lanes.get(lane) ?? Promise.resolve())
			.then(() => this.#carry(row))
			.catch((error) => this.#report("an act of the phone", error))
			.finally(() => {
				if (this.#lanes.get(lane) === run) this.#lanes.delete(lane);
			});
		this.#lanes.set(lane, run);
	}

	/** Brings one act to its chat, and settles it. */
	async #carry(row: StoredAct): Promise<void> {
		const signal = this.#stop.signal;
		// The time counts from the press, not from the turn of the act: an engine that hangs, a slow disk or a computer that
		// slept hold it up too, and what the owner wanted then is no more what the agent does now.
		const end = row.takenAt + END_MS[row.kind];
		const until = Math.min(this.#clock.now() + TRY_MS[row.kind], end);
		let why = "";
		while (!signal.aborted) {
			if (this.#clock.now() >= until) return this.#settle(row, "refused", why || "late");
			const slot = this.#openThread(row.address);
			if (slot === undefined) {
				why = "waits";
				await sleepFixed(this.#clock, RETRY_MS, signal);
				continue;
			}
			slot.users++;
			try {
				await this.#until(
					slot,
					until - this.#clock.now(),
					undefined,
					() => slot.head?.link === "live" || isOver(slot),
				);
				if (signal.aborted) return;
				const { head } = slot;
				if (head === undefined || head.link !== "live") return this.#settle(row, "refused", why || "not_live");
				const refusal = refusalOf(row, head);
				if (refusal !== undefined) return this.#settle(row, "refused", refusal);
				const sent = { ...row, step: "sent" as const, sentAt: this.#clock.now() as EpochMs, sentTurn: head.turn };
				// Before the engine gets it: after a crash from here on, nobody sends it again.
				if (!(await this.#write(sent))) return;
				if (this.#clock.now() >= end) return this.#settle(sent, "refused", "late");
				const outcome = await this.#hand(sent);
				if (signal.aborted) return;
				if (outcome.result === "accepted") return this.#settle(sent, "arrived", stopWordOf(row, outcome));
				if (outcome.result === "refused") {
					if (!PASSING.has(outcome.why) || this.#clock.now() >= until)
						return this.#settle(sent, "refused", outcome.why, outcome.reason);
					why = outcome.why;
					if (!(await this.#write({ ...sent, step: "written" }))) return;
				} else {
					await this.#until(slot, PROOF_MS, undefined, () => this.#isProven(sent, slot));
					if (signal.aborted) return;
					return this.#isProven(sent, slot)
						? this.#settle(sent, "arrived", "shown")
						: this.#settle(sent, "unsure", outcome.why, outcome.reason);
				}
			} finally {
				this.#leave(slot);
			}
			await sleepFixed(this.#clock, RETRY_MS, signal);
		}
	}

	/** Gives an act to the engine of its chat, one time. */
	async #hand(row: StoredAct): Promise<HcChatOutcome> {
		try {
			return await this.#o.runScoped(this.#stop.signal, (ctx) =>
				row.kind === "send"
					? this.#o.source.send(row.address, row.session, row.text, ctx)
					: this.#o.source.stop(
							row.address,
							{ session: row.session, turn: row.turn, coreTurn: coreTurnOf(row) },
							ctx,
						),
			);
		} catch (error) {
			if (!this.#stop.signal.aborted) this.#report("handing an act to the chat", error);
			return { result: "unconfirmed", why: "lost", reason: "" };
		}
	}

	/**
	 * Whether the chat shows the text of `row`: a prompt with the same words in a later turn and at a later time. One
	 * prompt stands for one act: the acts with the same words take the prompts in their order. It is no receipt, because
	 * somebody else can have typed the same words.
	 */
	#isProven(row: StoredAct, slot: ThreadSlot): boolean {
		if (row.kind !== "send" || row.text === "" || slot.head?.session !== row.session) return false;
		const text = row.text.trim();
		// The oldest first. An act of another moment has another row object, so the ID tells which one is `row`.
		const prompts = slot.log.rows.filter(({ item }) => item.kind === "prompt" && item.text.trim() === text).reverse();
		const same = [...this.#acts.values()]
			.filter(
				({ act, hash, sentAt, state }) => act !== row.act && hash === row.hash && sentAt > 0 && state !== "refused",
			)
			.concat(row)
			.sort((a, b) => a.sentAt - b.sentAt || a.takenAt - b.takenAt);
		for (const each of same) {
			const at = prompts.findIndex(
				(prompt) =>
					Number(prompt.key.slice(0, prompt.key.indexOf("|"))) > each.sentTurn &&
					prompt.at !== null &&
					prompt.at >= each.sentAt,
			);
			if (each === row) return at >= 0;
			if (at >= 0) prompts.splice(at, 1);
		}
		return false;
	}

	#settle(row: StoredAct, state: "arrived" | "refused" | "unsure", why: string, reason = ""): Promise<void> {
		const at = this.#clock.now() as EpochMs;
		// The words are kept only where the chat can still prove them.
		const text = state === "unsure" ? row.text : "";
		return this.#write({ ...row, step: "final", open: false, state, why, reason, text, at }).then(() => {});
	}

	/** Stores `row`, again and again until it is stored: else a restart would tell another story. */
	async #write(row: StoredAct): Promise<boolean> {
		const signal = this.#stop.signal;
		for (let tries = 0; !signal.aborted && this.#ctx !== undefined; tries++) {
			try {
				await this.#o.store.write(row, this.#ctx);
				this.#show(row);
				return true;
			} catch (error) {
				if (signal.aborted) return false;
				this.#report("storing an act", error);
				await sleepFixed(this.#clock, Math.min(10_000, RETRY_MS * 2 ** tries), signal);
			}
		}
		return false;
	}

	/** Shows `row` to its phone. */
	#show(row: StoredAct): void {
		const before = this.#acts.get(row.act);
		this.#acts.set(row.act, row);
		if (before !== undefined && before.state === row.state && before.why === row.why) return;
		this.#actSeqs.set(row.signIn, (this.#actSeqs.get(row.signIn) ?? 0) + 1);
		for (const wake of [...(this.#actWaiters.get(row.signIn) ?? [])]) wake();
	}

	#actsOf(signIn: string, address?: string): ActWord[] {
		const from = this.#clock.now() - ACT_SHOW_MS;
		const words: ActWord[] = [];
		for (const row of this.#acts.values()) {
			if (!row.open && row.at <= from) this.#acts.delete(row.act);
			else if (row.signIn === signIn && (address === undefined || row.address === address))
				words.push(actWordOf(row));
		}
		return words;
	}

	/** Whether `signIn` may give one more act now, and counts it. */
	#isInPace(signIn: string, now: number): boolean {
		const times = (this.#pace.get(signIn) ?? []).filter((at) => at > now - MINUTE_MS);
		const open =
			[...this.#acts.values()].filter((row) => row.open && row.signIn === signIn).length +
			[...this.#coming].filter(([act, by]) => by === signIn && !this.#acts.has(act)).length;
		const isIn = times.length < ACTS_PER_MINUTE && open < ACTS_OPEN_MAX;
		if (isIn) times.push(now);
		this.#pace.set(signIn, times);
		return isIn;
	}

	// What is followed

	#openList(): ListSlot {
		if (this.#list !== undefined) return this.#list;
		const slot: ListSlot = { ...followed(this.#clock.now()), state: "starting", readAt: 0, chats: [], seq: 0 };
		this.#list = slot;
		const show = (state: ChatsState, chats: readonly ChatEntry[], readAt: number) => {
			slot.readAt = readAt;
			if (slot.state === state && sameJson(slot.chats as never, chats as never)) return;
			slot.state = state;
			slot.chats = chats;
			slot.seq = ++this.#count;
			for (const wake of [...slot.waiters]) wake();
		};
		this.#follow(slot, "the chat list", (ctx) =>
			this.#o.source.followList(
				(event) => {
					if (event.kind !== "snap") {
						if (event.kind === "unavailable") return show("no_chat", [], 0);
						return show(slot.chats.length > 0 ? "lost" : "starting", slot.chats, slot.readAt);
					}
					const { meta } = event.snap;
					if (meta.kind === "reading") return show("starting", [], 0);
					const problem = meta.problem?.code;
					const state =
						problem === undefined ? "live" : problem === "no_hc" || problem === "no_core" ? "no_hc" : "lost";
					show(state, chatsOf(event.snap), meta.kind === "list" ? meta.at : 0);
				},
				slot.stop.signal,
				ctx,
			),
		);
		return slot;
	}

	#openThread(address: string): ThreadSlot | undefined {
		const known = this.#threads.get(address);
		if (known !== undefined) return known;
		if (this.#threads.size >= THREADS_MAX) {
			const idle = [...this.#threads.values()].filter(({ users }) => users === 0);
			const oldest = idle.sort((a, b) => a.usedAt - b.usedAt)[0];
			if (oldest === undefined) return undefined;
			this.#end(oldest);
		}
		const slot: ThreadSlot = {
			...followed(this.#clock.now()),
			address,
			id: ++this.#count,
			log: new RowLog(),
			head: undefined,
			absent: false,
			headSeq: 0,
		};
		this.#threads.set(address, slot);
		const wake = () => {
			for (const each of [...slot.waiters]) each();
		};
		this.#follow(slot, "a chat", (ctx) =>
			this.#o.source.followThread(
				address,
				(event) => {
					const head =
						event.kind === "snap"
							? event.snap.head
							: slot.head && { ...slot.head, link: "lost" as const, state: "unknown" as const, requests: [] };
					const absent = event.kind === "unavailable";
					const isNew =
						absent !== slot.absent ||
						(head === undefined
							? slot.head !== undefined
							: slot.head === undefined ||
								!sameJson(headWordOf(address, head) as never, headWordOf(address, slot.head) as never));
					slot.absent = absent;
					slot.head = head;
					if (isNew) slot.headSeq++;
					const isChanged = event.kind === "snap" && slot.log.update(event.snap.rows);
					if (!isNew && !isChanged) return;
					if (isChanged) this.#proveLate(slot);
					wake();
				},
				slot.stop.signal,
				ctx,
			),
		);
		return slot;
	}

	/** A text of which nothing was known is in the chat after all. */
	#proveLate(slot: ThreadSlot): void {
		for (const row of this.#acts.values())
			if (row.state === "unsure" && row.address === slot.address && this.#isProven(row, slot))
				void this.#settle(row, "arrived", "shown");
	}

	#follow(slot: Followed, what: string, run: (ctx: Ctx) => Promise<void>): void {
		this.#o.runScoped(slot.stop.signal, run).catch((error) => {
			if (!slot.stop.signal.aborted) this.#report(`following ${what}`, error);
		});
	}

	/** Lets go of `slot`, and ends it when nobody asks again for a while. */
	#leave(slot: ListSlot | ThreadSlot): void {
		slot.users--;
		slot.usedAt = this.#clock.now();
		if (slot.users > 0) return;
		this.#clock.clearTimeout(slot.timer);
		// The end of the server ended it already.
		if (slot.stop.signal.aborted) return;
		slot.timer = this.#clock.setTimeout(() => {
			if (slot.users === 0) this.#end(slot);
		}, LINGER_MS);
	}

	#end(slot: ListSlot | ThreadSlot): void {
		slot.stop.abort();
		this.#clock.clearTimeout(slot.timer);
		if ("log" in slot) {
			if (this.#threads.get(slot.address) === slot) this.#threads.delete(slot.address);
		} else if (this.#list === slot) this.#list = undefined;
	}

	// Who waits

	/** Waits at most `ms` until `isDone`, looking at each change of `slot`. */
	#until(slot: Followed, ms: number, ctx: Context | undefined, isDone: () => boolean): Promise<void> {
		return this.#wait([slot.waiters], ms, ctx, isDone);
	}

	/** The long poll: waits for a change, and ends the oldest hold of this sign-in when it has too many. */
	async #hold(
		signIn: string,
		slot: Followed,
		seconds: number,
		most: number,
		ctx: Context,
		isDone: () => boolean,
	): Promise<void> {
		if (seconds <= 0 || isDone()) return;
		const holds = this.#holds.get(signIn) ?? new Set<() => void>();
		const acts = this.#actWaiters.get(signIn) ?? new Set<() => void>();
		this.#holds.set(signIn, holds);
		this.#actWaiters.set(signIn, acts);
		for (const wake of [...holds].slice(0, Math.max(0, holds.size - most + 1))) {
			holds.delete(wake);
			wake();
		}
		const own = new Set<() => void>();
		let isEnded = false;
		const end = () => {
			isEnded = true;
			for (const look of [...own]) look();
		};
		holds.add(end);
		try {
			await this.#wait([slot.waiters, acts, own], seconds * 1000, ctx, () => isEnded || isDone());
			if (isDone()) await sleepFixed(this.#clock, GATHER_MS, this.#stop.signal);
		} finally {
			holds.delete(end);
			if (holds.size === 0) {
				this.#holds.delete(signIn);
				this.#actWaiters.delete(signIn);
			}
		}
	}

	#wait(sets: readonly Set<() => void>[], ms: number, ctx: Context | undefined, isDone: () => boolean): Promise<void> {
		const signals = [this.#stop.signal, ...(ctx?.abortSignal ? [ctx.abortSignal] : [])];
		if (isDone() || ms <= 0 || signals.some(({ aborted }) => aborted)) return Promise.resolve();
		return new Promise((resolve) => {
			const finish = () => {
				this.#clock.clearTimeout(timer);
				for (const set of sets) set.delete(look);
				for (const signal of signals) signal.removeEventListener("abort", finish);
				resolve();
			};
			const look = () => {
				if (isDone()) finish();
			};
			const timer = this.#clock.setTimeout(finish, ms);
			for (const set of sets) set.add(look);
			for (const signal of signals) signal.addEventListener("abort", finish, { once: true });
		});
	}

	#report(what: string, error: unknown): void {
		if (this.#ctx !== undefined) reportError(`phone-desk: ${what}`, error, this.#ctx);
	}
}

const followed = (now: number): Followed => ({
	stop: new AbortController(),
	waiters: new Set(),
	users: 0,
	usedAt: now,
	timer: undefined,
});

/** Whether the first look at a chat is over: it is shown, or it is known why not. */
const isLooked = ({ head, absent, log }: ThreadSlot): boolean =>
	absent ||
	(head !== undefined &&
		head.link !== "connecting" &&
		!(head.link === "live" && head.turn >= 0 && log.rows.length === 0));

/** Whether a chat that is not live does not become it by itself. */
const isOver = ({ head, absent }: ThreadSlot): boolean => absent || head?.link === "ended" || head?.link === "refused";

/** Why `row` does not go to a chat with this `head`: the owner saw another one. The engine checks it once more. */
function refusalOf(row: StoredAct, head: HcChatHead): string | undefined {
	if (head.guessed) return "guessed";
	if (head.session !== row.session) return "other_session";
	if (head.write !== "yes") return "read_only";
	if (row.kind === "send") return undefined;
	return head.turn === row.turn && coreTurnOf(row) === head.coreTurn ? undefined : "other_turn";
}

/** The turn counter of hc as the owner saw it. */
const coreTurnOf = ({ coreTurn }: StoredAct): number | null => (coreTurn === -1 ? null : coreTurn);

/** What the stop key did, in the words of `hc interrupt`: only `stopped` says that the turn is over. */
const STOPS = new Set(["stopped", "still_working", "exited"]);
const stopWordOf = ({ kind }: StoredAct, { reason }: HcChatOutcome): string => {
	if (kind !== "stop") return "";
	return STOPS.has(reason) ? reason : "unknown";
};

const RANKS = ["blocked", "error", "working", "done", "idle", "unknown"];

/** The coordinators that have a chat, Commandr first, then this machine, then who waits for the owner. */
export function chatsOf({ agents, inbox }: Pick<ListSnap, "agents" | "inbox">): readonly ChatEntry[] {
	const offered = new Set(inbox.kind === "list" ? inbox.agents.map(({ address }) => address) : []);
	const isCommandr = ({ space, machine }: HcChatListed) => space === "commandr" && machine === "";
	return agents
		.filter(({ role, address }) => role === "coordinator" && offered.has(address))
		.sort(
			(a, b) =>
				Number(isCommandr(b)) - Number(isCommandr(a)) ||
				Number(a.machine !== "") - Number(b.machine !== "") ||
				RANKS.indexOf(a.state) - RANKS.indexOf(b.state) ||
				a.order - b.order,
		)
		.slice(0, CHATS_MAX)
		.map((agent) => ({
			address: agent.address,
			name: agent.name || agent.title || agent.address,
			title: agent.title,
			space: agent.space,
			machine: agent.machine,
			commandr: isCommandr(agent),
			state: agent.state,
			waitsFor: agent.waitsFor,
			updatedAt: agent.updatedAt ?? 0,
		}));
}
