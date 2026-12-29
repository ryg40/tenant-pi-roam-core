// Test stand-ins: deterministic `FakeClock` and controllable `TestAgentSource` implementing the design-page `Source` seam.

import { randomBytes } from "node:crypto";
import type { Ctx } from "@earendil-works/pi-roam/v1";
import type { DeskClock, DeskTimings } from "../delivery.ts";
import type { Looked, LookTarget, Prepared, Sent, Source, SourceSnapshot, SourceTimeouts } from "../source.ts";
import {
	type Answer,
	type Ended,
	originalWordsOf,
	type PressBy,
	type SourcePart,
	type SourceQuestion,
	type Words,
} from "../wire.ts";

/** One delivery recorded by the stand-in agent, including any duplicate delivery. */
export type DeliveryLog = {
	readonly at: number;
	readonly q: string;
	readonly by: PressBy;
	readonly answers: readonly Answer[];
	readonly words: readonly Words[];
	readonly version: string;
	readonly nth: number;
};

type DoneEntry =
	| { readonly kind: "answered"; readonly by: PressBy; readonly answer: readonly Words[]; readonly at: number }
	| { readonly kind: "gone"; readonly at: number };

type TimerEntry = { readonly id: number; readonly fn: () => void; at: number; readonly intervalMs: number | undefined };

/** Deterministic fake clock: tests advance virtual time without wall-clock waits. */
export class FakeClock implements DeskClock {
	#now: number;
	#nextId = 1;
	readonly #timers = new Map<number, TimerEntry>();

	constructor(startMs = 1_798_150_000_000) {
		this.#now = startMs;
	}

	now(): number {
		return this.#now;
	}

	setTimeout(fn: () => void, ms: number): number {
		const id = this.#nextId++;
		this.#timers.set(id, { id, fn, at: this.#now + Math.max(0, ms), intervalMs: undefined });
		return id;
	}

	clearTimeout(id: unknown): void {
		if (typeof id === "number") this.#timers.delete(id);
	}

	setInterval(fn: () => void, ms: number): number {
		const id = this.#nextId++;
		const step = Math.max(1, ms);
		this.#timers.set(id, { id, fn, at: this.#now + step, intervalMs: step });
		return id;
	}

	clearInterval(id: unknown): void {
		if (typeof id === "number") this.#timers.delete(id);
	}

	/** Flushes microtask/macrotask turns so async loops reach their next timer or gate. */
	async settle(turns = 8): Promise<void> {
		for (let i = 0; i < turns; i++) await new Promise((r) => setImmediate(r));
	}

	/** Advances virtual time by `ms`, firing due timers in chronological order and flushing async turns after each step. */
	async advance(ms: number): Promise<void> {
		const target = this.#now + ms;
		await this.settle(4);
		for (;;) {
			let next: TimerEntry | undefined;
			for (const entry of this.#timers.values()) {
				if (
					entry.at <= target &&
					(next === undefined || entry.at < next.at || (entry.at === next.at && entry.id < next.id))
				) {
					next = entry;
				}
			}
			if (next === undefined) break;
			this.#now = next.at;
			if (next.intervalMs === undefined) this.#timers.delete(next.id);
			else next.at += next.intervalMs;
			next.fn();
			await this.settle(4);
		}
		this.#now = target;
		await this.settle(4);
	}
}

/** Default single-part question used across tests. */
export const DEFAULT_PARTS: readonly SourcePart[] = [
	{
		part: "0",
		header: "Watering",
		text: "Which beds get the drip line first?",
		many: false,
		own: true,
		need: true,
		picked: null,
		choices: [
			{
				id: "0",
				label: "Tomatoes and beans",
				original: "Tomatoes and beans",
				text: "They lose the most water.",
				recommended: true,
				risk: false,
			},
			{
				id: "1",
				label: "Herbs only",
				original: "Herbs only",
				text: "One line, 15 minutes.",
				recommended: false,
				risk: false,
			},
			{
				id: "2",
				label: "All beds in turns",
				original: "All beds in turns",
				text: "Needs a second timer.",
				recommended: false,
				risk: false,
			},
			{
				id: "3",
				label: "Delete the plan",
				original: "Delete the plan",
				text: "It cannot be undone.",
				recommended: false,
				risk: true,
			},
		],
	},
];

/** Parts where the displayed label strips `(Recommended)` while `original` keeps the agent's exact words. */
export const RECOMMENDED_PARTS: readonly SourcePart[] = [
	{
		...DEFAULT_PARTS[0]!,
		choices: [
			{ ...DEFAULT_PARTS[0]!.choices[0]!, original: "Tomatoes and beans (Recommended)" },
			...DEFAULT_PARTS[0]!.choices.slice(1),
		],
	},
];

/** Two-part question with one single-choice part and one multi-choice part. */
export const TWO_PARTS: readonly SourcePart[] = [
	{
		part: "0",
		header: "Bed",
		text: "Bed: which one?",
		many: false,
		own: true,
		need: true,
		picked: null,
		choices: [
			{ id: "0", label: "Bed A", original: "Bed A", text: "", recommended: true, risk: false },
			{ id: "1", label: "Bed B", original: "Bed B", text: "", recommended: false, risk: false },
			{ id: "2", label: "Bed C", original: "Bed C", text: "", recommended: false, risk: false },
		],
	},
	{
		part: "1",
		header: "Tools",
		text: "Tools: which one?",
		many: true,
		own: true,
		need: true,
		picked: null,
		choices: [
			{ id: "0", label: "Tools A", original: "Tools A", text: "", recommended: true, risk: false },
			{ id: "1", label: "Tools B", original: "Tools B", text: "", recommended: false, risk: false },
			{ id: "2", label: "Tools C", original: "Tools C", text: "", recommended: false, risk: false },
		],
	},
];

/** Controllable stand-in source shared across server restarts. */
export class TestAgentSource implements Source {
	readonly name: string;
	readonly timeouts: SourceTimeouts;
	readonly open = new Map<string, SourceQuestion>();
	readonly done = new Map<string, DoneEntry>();
	readonly deliveries: DeliveryLog[] = [];
	readonly lookCalls: { readonly target: LookTarget; readonly at: number }[] = [];
	readonly prepareCalls: { readonly q: string; readonly answers: readonly Answer[]; readonly at: number }[] = [];
	readonly sendCalls: { readonly q: string; readonly version: string; readonly at: number }[] = [];
	readonly listeners = new Set<(snapshot: SourceSnapshot) => void>();
	readonly clock: () => number;
	ready = true;
	noHc = false;
	followCalls = 0;
	onPrepare:
		| ((
				question: SourceQuestion,
				answers: readonly Answer[],
				ctx: Ctx,
		  ) => Promise<Prepared | undefined> | Prepared | undefined)
		| undefined;
	onSend:
		| ((
				question: SourceQuestion,
				answers: readonly Answer[],
				version: string,
				ctx: Ctx,
		  ) => Promise<Sent | undefined> | Sent | undefined)
		| undefined;
	onLook: ((target: LookTarget, ctx: Ctx) => Promise<Looked | undefined> | Looked | undefined) | undefined;
	#versionSeq = 0;

	constructor(
		clock: () => number = () => Date.now(),
		name = "dialogs",
		timeouts: SourceTimeouts = { prepareMs: 15_000, sendMs: 120_000, lookMs: 15_000 },
	) {
		this.clock = clock;
		this.name = name;
		this.timeouts = timeouts;
	}

	/** Adds or updates an open question (bumping `version` unless explicitly provided) and notifies followers. */
	ask(overrides: Partial<SourceQuestion> = {}): SourceQuestion {
		const id = overrides.q ?? `q_${randomBytes(12).toString("hex")}`;
		const q: SourceQuestion = {
			q: id,
			kind: "dialog",
			address: `t${1 + ((this.open.size + this.done.size) % 7)}`,
			from: "garden-planner",
			space: "Garden",
			at: this.clock(),
			quiet: false,
			open: true,
			note: "",
			parts: DEFAULT_PARTS,
			lookup: { item: `item_${id.slice(2, 10)}` },
			...overrides,
			version: overrides.version ?? `v_${++this.#versionSeq}`,
		};
		this.open.set(q.q, q);
		this.emit();
		return q;
	}

	/** Answers `q` as the owner's desk, removing it from `open`. */
	answerAtDesk(q: string, answers: readonly Answer[], emit = true): readonly Words[] | undefined {
		const question = this.open.get(q);
		if (question === undefined) return undefined;
		const words = originalWordsOf(question.parts, answers);
		this.open.delete(q);
		this.done.set(q, { kind: "answered", by: "desk", answer: words, at: this.clock() });
		if (emit) this.emit();
		return words;
	}

	/** Removes `q` without an answer (`gone`). */
	end(q: string): void {
		if (this.open.delete(q)) {
			this.done.set(q, { kind: "gone", at: this.clock() });
			this.emit();
		}
	}

	/** Removes `q` from both `open` and `done`. */
	vanish(q: string): void {
		this.open.delete(q);
		this.done.delete(q);
		this.emit();
	}

	setState(next: { readonly ready?: boolean; readonly noHc?: boolean }): void {
		if (next.ready !== undefined) this.ready = next.ready;
		if (next.noHc !== undefined) this.noHc = next.noHc;
		this.emit();
	}

	deliveriesOf(q: string): readonly DeliveryLog[] {
		return this.deliveries.filter((entry) => entry.q === q);
	}

	emit(): void {
		const snapshot = this.#snapshot();
		for (const told of this.listeners) told(snapshot);
	}

	async follow(told: (now: SourceSnapshot) => void, ctx: Ctx): Promise<void> {
		this.followCalls++;
		this.listeners.add(told);
		told(this.#snapshot());
		try {
			const signal = ctx.abortSignal;
			if (signal !== undefined && !signal.aborted) {
				await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
			}
		} finally {
			this.listeners.delete(told);
		}
	}

	async prepare(question: SourceQuestion, answers: readonly Answer[], ctx: Ctx): Promise<Prepared> {
		this.prepareCalls.push({ q: question.q, answers, at: this.clock() });
		if (this.onPrepare !== undefined) {
			const custom = await this.onPrepare(question, answers, ctx);
			if (custom !== undefined) return custom;
		}
		return { kind: "ready" };
	}

	/** Deliberately accepts a second delivery for the same question so tests catch missing serialization. */
	async send(question: SourceQuestion, answers: readonly Answer[], version: string, ctx: Ctx): Promise<Sent> {
		this.sendCalls.push({ q: question.q, version, at: this.clock() });
		if (this.onSend !== undefined) {
			const custom = await this.onSend(question, answers, version, ctx);
			if (custom !== undefined) return custom;
		}
		if (ctx.abortSignal?.aborted) return { kind: "unknown" };
		const words = originalWordsOf(question.parts, answers);
		const prior = this.deliveriesOf(question.q).length;
		this.deliveries.push({ at: this.clock(), q: question.q, by: "phone", answers, words, version, nth: prior + 1 });
		this.open.delete(question.q);
		this.done.set(question.q, { kind: "answered", by: "phone", answer: words, at: this.clock() });
		this.emit();
		return { kind: "taken", answer: words, by: "phone" };
	}

	async look(target: LookTarget, ctx: Ctx): Promise<Looked> {
		this.lookCalls.push({ target, at: this.clock() });
		if (this.onLook !== undefined) {
			const custom = await this.onLook(target, ctx);
			if (custom !== undefined) return custom;
		}
		const ended = this.done.get(target.q);
		if (ended !== undefined) {
			return ended.kind === "gone" ? { kind: "gone" } : { kind: "answered", answer: ended.answer, by: ended.by };
		}
		const open = this.open.get(target.q);
		return open !== undefined ? { kind: "open", q: open.q } : { kind: "unknown" };
	}

	#snapshot(): SourceSnapshot {
		const ended: Ended[] = [];
		for (const [q, entry] of this.done) {
			ended.push(
				entry.kind === "answered"
					? { q, how: "answered", by: entry.by, answer: entry.answer, at: entry.at }
					: { q, how: "gone", by: "", answer: [], at: entry.at },
			);
		}
		return { ready: this.ready, noHc: this.noHc, open: [...this.open.values()], ended };
	}
}

export const STAND_IN_KEY = "__phoneDeskTestSource";
export const CLOCK_KEY = "__phoneDeskTestClock";

/** Stand-in replacement files written into the test copy of the plugin folder. */
export function standInFiles(timings?: DeskTimings): Readonly<Record<string, string>> {
	return {
		"agents.ts": `export async function followHcAgents(_host, onChange, ctx) {
	onChange({ kind: "live", agents: [], total: 0 });
	const s = ctx.abortSignal;
	if (s && !s.aborted) await new Promise((r) => s.addEventListener("abort", () => r(), { once: true }));
}
`,
		"dialogs.ts": `export function createDialogsSource() {
	return globalThis[${JSON.stringify(STAND_IN_KEY)}];
}
`,
		"server.ts": `import { defineFacet } from "@earendil-works/pi-roam/v1";
import { createDialogsSource } from "./dialogs.ts";
import { createReportsSource } from "./reports.ts";
import { serveRoutes } from "./routes.ts";
import { serveStore } from "./store.ts";

export default defineFacet((host) => {
	serveStore(host);
	serveRoutes(host, [createDialogsSource(), createReportsSource()], ${timings === undefined ? "undefined" : JSON.stringify(timings)}, globalThis[${JSON.stringify(CLOCK_KEY)}]);
});
`,
	};
}
