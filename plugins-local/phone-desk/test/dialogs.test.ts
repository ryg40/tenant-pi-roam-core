// Tests for `desk-design/receipts.md` version 5 (rules 1-8), real SQLite store rules, and `risk.ts`.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	type EpochMs,
	type FacetHost,
	type JsonValue,
	type OrderedValueObserver,
	openStore,
	type PiRoamPrincipal,
	Server,
	sqliteBackend,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import type { HcAgentsWatchState } from "../agents.ts";
import { type DeskStore, PhoneDesk } from "../desk.ts";
import {
	chatProof,
	dialogQuestionId,
	lookupOfRequest,
	mapHcChatOutcome,
	type QuestionState,
	stepQuestion,
	stripRecommended,
} from "../dialog-protocol.ts";
import { createDialogsSource, type DialogsBackend, type ThreadEvent, type ThreadSnap } from "../dialogs.ts";
import {
	type HcAgent,
	HcAgentsFollowed,
	HcChatDesk,
	HcChatFollowedThread,
	type HcChatHead,
	type HcChatOutcome,
	type HcChatQuestion,
	type HcChatRequest,
	type HcChatRequestAnswer,
	type HcChatRow,
	type HcOverview,
} from "../joints.ts";
import { isChoiceRisky, isRiskyByWords } from "../risk.ts";
import type { Source, SourceSnapshot } from "../source.ts";
import { Store, type SyncEndedInput, serveStore } from "../store.ts";
import { compareWords, type SourceQuestion, type Words } from "../wire.ts";
import { FakeClock } from "./stand-in.ts";

const execFileAsync = promisify(execFile);
const FAKE_CTX = context as unknown as Ctx;
const T0 = 1_798_150_000_000;
const TERM = "1798149900000";
const SESS = "sess-1";
const qOf = (a: string, r: Pick<HcChatRequest, "kind" | "item" | "digest" | "id">) =>
	dialogQuestionId(a, TERM, SESS, r);
const openOf = (snaps: readonly SourceSnapshot[], q: string) => snaps.at(-1)!.open.find((x) => x.q === q);
const allEnded = (snaps: readonly SourceSnapshot[], q: string) =>
	snaps.flatMap((s) => s.ended).filter((e) => e.q === q);
const w0 = (words: string): Words[] => [{ part: "0", words }];
const ans0 = [{ part: "0", choices: ["0"], own: null }];
const look = (s: Source, q: string, address: string, lookup: JsonValue) => s.look({ q, address, lookup }, FAKE_CTX);

const makeQ = (
	header: string,
	text: string,
	opts: readonly (readonly [string, string])[],
	multi = false,
): HcChatQuestion => ({
	header,
	text,
	multi,
	options: opts.map(([label, description]) => ({ label, description })),
	answer: "",
});
const makeAgent = (address: string, o: Partial<HcAgent> = {}): HcAgent => ({
	address,
	group: "needs-you",
	pinned: false,
	title: `agent-${address}`,
	program: "claude-code",
	space: "Garden",
	machine: "",
	folder: "/garden",
	since: T0 as EpochMs,
	turn: 1,
	quiet: false,
	commandr: false,
	...o,
});
const makeHead = (o: Partial<HcChatHead> = {}): HcChatHead => ({
	link: "live",
	problem: null,
	program: "claude-code",
	terminal: TERM,
	model: "haiku",
	level: "",
	session: SESS,
	turn: 1,
	coreTurn: 1,
	commandWaits: false,
	write: "yes",
	state: "blocked",
	waitsFor: "question",
	note: "",
	guessed: false,
	confirmed: true,
	earlierTurns: 0,
	requests: [],
	screen: null,
	...o,
});
const DEFAULT_QS = [
	makeQ("Path", "Which path should we edge first?", [
		["Gravel path (Recommended)", "Quick to lay before rain."],
		["Delete old beds", "Clears the south plot."],
		["Stone border", "Remove production watering line."],
	]),
];
const makeReq = (o: Partial<HcChatRequest> = {}): HcChatRequest => ({
	id: "req_0123456789abcdef0123456789abcdef",
	rev: 1,
	item: "item_q1",
	digest: "digest_q1",
	kind: "question",
	summary: "Which path?",
	tool: "",
	arg: "",
	argCut: false,
	questions: DEFAULT_QS,
	decisions: ["accept"],
	freeText: true,
	...o,
});
const reqBy = (tag: string, o?: Partial<HcChatRequest>) => makeReq({ item: `item_${tag}`, digest: `dig_${tag}`, ...o });
const makeRow = (
	req: Pick<HcChatRequest, "item" | "questions">,
	state: "open" | "answered" | "cancelled",
	answers: readonly string[] = [],
	opts: { at?: EpochMs; originals?: readonly (string | undefined)[]; cut?: boolean } = {},
): HcChatRow => ({
	key: `1|${req.item}`,
	n: 1,
	at: opts.at ?? ((T0 + 5_000) as EpochMs),
	cut: opts.cut === true,
	item: {
		kind: "question",
		state,
		questions: req.questions.map((q, i) => {
			const orig = opts.originals ? opts.originals[i] : state === "answered" ? answers[i] : undefined;
			return { ...q, answer: answers[i] ?? "", ...(orig !== undefined ? { original: orig } : {}) };
		}),
	},
});
const openSnap = (r: HcChatRequest, h?: Partial<HcChatHead>): ThreadSnap => ({
	head: makeHead({ requests: [r], ...h }),
	rows: [makeRow(r, "open")],
});
const ansSnap = (
	r: HcChatRequest,
	ans: readonly string[],
	h?: Partial<HcChatHead>,
	o?: { originals?: readonly (string | undefined)[] },
): ThreadSnap => ({ head: makeHead({ state: "done", ...h }), rows: [makeRow(r, "answered", ans, o)] });
const LOST_SNAP: ThreadSnap = { head: makeHead({ link: "lost" }), rows: [] };

const syncOpen = (
	st: DeskStore,
	q: Pick<SourceQuestion, "q" | "address" | "lookup" | "parts"> & { real?: boolean },
	now = T0,
) => {
	const item = {
		source: "dialogs",
		q: q.q,
		address: q.address,
		at: T0 as EpochMs,
		real: q.real ?? true,
		lookup: q.lookup,
		parts: [...q.parts],
	};
	return st.syncDesk({ live: true, open: [item], ended: [], now: now as EpochMs, refreshMs: 1_000 }, context);
};

const waitAbort = (s?: AbortSignal): Promise<void> =>
	s && !s.aborted ? new Promise((r) => s.addEventListener("abort", () => r(), { once: true })) : Promise.resolve();

class FakeDialogsBackend implements DialogsBackend {
	agentsListener?: (state: HcAgentsWatchState) => void;
	readonly openThreads = new Map<string, (event: ThreadEvent) => void>();
	readonly snaps = new Map<string, ThreadSnap>();
	onAnswer?: (address: string, answer: HcChatRequestAnswer) => Promise<HcChatOutcome> | HcChatOutcome;
	onReadOnce?: (address: string, ctx: Ctx) => Promise<ThreadSnap>;
	loadState?: DialogsBackend["loadState"];
	setAgents = (s: HcAgentsWatchState) => this.agentsListener?.(s);
	setThread = (a: string, snap: ThreadSnap) => {
		this.snaps.set(a, snap);
		this.openThreads.get(a)?.({ kind: "snap", snap });
	};
	async followAgents(onUpdate: (s: HcAgentsWatchState) => void, ctx: Ctx) {
		this.agentsListener = onUpdate;
		await waitAbort(ctx.abortSignal);
		this.agentsListener = undefined;
	}
	async followThread(a: string, onEvent: (e: ThreadEvent) => void, signal: AbortSignal) {
		this.openThreads.set(a, onEvent);
		const snap = this.snaps.get(a);
		if (snap) onEvent({ kind: "snap", snap });
		await waitAbort(signal);
		this.openThreads.delete(a);
	}
	readThreadOnce(a: string, ctx: Ctx) {
		if (this.onReadOnce) return this.onReadOnce(a, ctx);
		return this.snaps.get(a)
			? Promise.resolve(this.snaps.get(a)!)
			: Promise.reject(new Error(`missing snap for ${a}`));
	}
	async answer(address: string, answer: HcChatRequestAnswer): Promise<HcChatOutcome> {
		return this.onAnswer
			? this.onAnswer(address, answer)
			: { result: "accepted", why: "bridge", reason: "", way: "hook" };
	}
}

async function startFollow(agents?: readonly HcAgent[], backend = new FakeDialogsBackend()) {
	const clock = new FakeClock(T0);
	const source = createDialogsSource(undefined, { backend, clock });
	const abort = new AbortController();
	const snapshots: SourceSnapshot[] = [];
	const done = source.follow((s) => snapshots.push(s), withAbortSignal(abort.signal, context) as unknown as Ctx);
	await clock.settle(4);
	if (agents) {
		backend.setAgents({ kind: "live", agents });
		await clock.settle(4);
	}
	const stop = async () => {
		abort.abort();
		await done;
	};
	return { clock, backend, source, snapshots, stop };
}

async function waitUntil(pred: () => boolean, label: string, ms = 3_000): Promise<void> {
	for (let end = Date.now() + ms; !pred() && Date.now() < end; ) await new Promise((r) => setTimeout(r, 15));
	if (!pred()) throw new Error(`waitUntil timed out: ${label}`);
}

async function createChordHarness(
	opts: { failFirstT5?: boolean; link?: HcChatHead["link"]; answerReq?: HcChatRequest } = {},
) {
	const dir = await mkdtemp(join(tmpdir(), "pd-chord-"));
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(join(dir, "store.db"))), context);
	let setOverview!: (next: HcOverview) => void;
	const headSetters = new Map<string, (next: HcChatHead) => void>();
	const rowsState = new Map<string, { rows: HcChatRow[]; readers: Set<OrderedValueObserver<HcChatRow>> }>();
	const blocked = new Map<string, { entered: PromiseWithResolvers<void>; gate: PromiseWithResolvers<void> }>();
	const deskCalls: { readonly address: string; readonly answer: HcChatRequestAnswer }[] = [];
	let failFirstT5 = opts.failFirstT5 === true;
	let dialogsSource!: Source;
	const rowEntry = (addr: string) => {
		const cur = rowsState.get(addr) ?? { rows: [], readers: new Set() };
		rowsState.set(addr, cur);
		return cur;
	};
	const pushRows = (addr: string, next: HcChatRow[]) => {
		const e = rowEntry(addr);
		e.rows = next;
		for (const r of e.readers) r.advance({ kind: "value", value: next, ops: [["r", next]], retired: false }, context);
	};
	const b = (addr: string) => {
		const p = { entered: Promise.withResolvers<void>(), gate: Promise.withResolvers<void>() };
		blocked.set(addr, p);
		return p;
	};
	const agentsFacet = defineFacet((h: FacetHost<PiRoamPrincipal>) => {
		h.serve(HcAgentsFollowed, (_p, self) => {
			const ov = self.writable<HcOverview>({ kind: "connecting" });
			setOverview = (next) => ov.set(next);
			return {
				overview: self.derive([ov], ([v]) => v),
				needsYou: self.derive([ov], () => null),
				unseen: self.derive([ov], () => []),
				called: self.events(),
			};
		});
	});
	const chatFacet = () =>
		defineFacet((h: FacetHost<PiRoamPrincipal>) => {
			const nil = async () => null;
			const refuse = async () => ({ result: "refused" as const, why: "not_live" as const, reason: "" });
			h.serve(HcChatFollowedThread, ({ address }, self) => {
				if (address === "t_fail") throw new Error("thread serve failed");
				const head = self.writable<HcChatHead>(makeHead({ link: opts.link ?? "connecting" }));
				headSetters.set(address, (next) => head.set(next));
				const entry = rowEntry(address);
				return {
					head: self.derive([head], ([v]) => v),
					rows: self.ordered(
						self.writable({}),
						async (_s, reader: OrderedValueObserver<HcChatRow>) => {
							if (address === "t5" && failFirstT5) {
								failFirstT5 = false;
								throw new Error("transient rows watch failure");
							}
							const blk = blocked.get(address);
							if (blk) {
								blk.entered.resolve();
								await blk.gate.promise;
							}
							entry.readers.add(reader);
							return { value: entry.rows, detach: () => void entry.readers.delete(reader) };
						},
						{ project: (row: HcChatRow) => row },
					),
					body: nil,
					again: nil,
				};
			});
			h.serve(HcChatDesk, () => ({
				send: refuse,
				stop: refuse,
				answer: async ({ address, answer }) => {
					deskCalls.push({ address, answer });
					const join = (a: HcChatRequestAnswer["answers"][number]) =>
						[...a.selected, ...(a.text !== null ? [a.text] : [])].join(", ");
					if (opts.answerReq) pushRows(address, [makeRow(opts.answerReq, "answered", answer.answers.map(join))]);
					headSetters.get(address)?.(makeHead({ state: "working", waitsFor: "" }));
					return { result: "accepted", why: "bridge", reason: "", way: "keys" };
				},
			}));
		});
	const facets = () => [
		{ name: "tenant.hc-agents", facet: agentsFacet },
		{ name: "tenant.hc-chat", facet: chatFacet() },
		{
			name: "tenant.phone-desk",
			facet: defineFacet((h: FacetHost<PiRoamPrincipal>) => {
				serveStore(h);
				dialogsSource = createDialogsSource(h);
			}),
		},
	];
	const cfg = {
		address: Server(),
		principal: { kind: "server" as const },
		principalKey: callerKey,
		store,
		onError: () => {},
	};
	const host = createHost<PiRoamPrincipal>(cfg);
	await host.load(facets(), context);
	const close = () =>
		Promise.all([host.close(context), store.close(context)]).then(() => rm(dir, { recursive: true, force: true }));
	return { host, facets, setOverview, headSetters, pushRows, block: b, deskCalls, dialogsSource, close };
}

async function runRowsWatchRealCases(): Promise<void> {
	let unhandled: unknown;
	process.on("unhandledRejection", (err) => {
		unhandled = err;
	});
	const h = await createChordHarness({ link: "live" });
	const req = makeReq();
	const lookup = lookupOfRequest(makeHead(), req);
	const q = qOf("t", req);
	try {
		const root = <T>(fn: (c: Ctx) => Promise<T>, sig?: AbortSignal) =>
			h.host.root(fn, sig ? withAbortSignal(sig, context) : context);
		for (const rejectLate of [false, true]) {
			const addr = rejectLate ? "t_stop_err" : "t_stop_ok";
			const b = h.block(addr);
			const ac = new AbortController();
			const done = root((c) => h.dialogsSource.follow(() => {}, c), ac.signal);
			h.setOverview({ kind: "live", machines: [], agents: [makeAgent(addr)] });
			await b.entered.promise;
			ac.abort(new Error("stopped"));
			if (rejectLate) b.gate.reject(new Error("late rows error"));
			else b.gate.resolve();
			await done.catch(() => {});
		}
		for (const reload of [false, true]) {
			const addr = reload ? "t_reload" : "t_timeout";
			const b = h.block(addr);
			const ac = new AbortController();
			const p = root((c) => h.dialogsSource.look({ q, address: addr, lookup }, c), reload ? undefined : ac.signal);
			await b.entered.promise;
			if (reload) {
				const rel = h.host.reload(h.facets(), context);
				b.gate.resolve();
				await rel;
				await p.catch(() => {});
			} else {
				ac.abort(new Error("look deadline"));
				b.gate.resolve();
				await assert.rejects(() => p, /look deadline/);
			}
		}
		await new Promise((r) => setTimeout(r, 30));
		assert.equal(unhandled, undefined, `unexpected unhandledRejection: ${String(unhandled)}`);
	} finally {
		await h.close();
	}
}

if (process.env.PHONE_DESK_WATCH_CHILD === "1") {
	await runRowsWatchRealCases();
} else {
	describe("Rules 1-3: proofs, compareWords, outcomes, risk words, Recommended, and IDs", () => {
		it("enforces compareWords, Proof 1/2, risk boundaries, labels, and question IDs", () => {
			for (const [a, b, exp] of [
				["Gravel, Stone", "Gravel, Stone", "same"],
				["mulch ", "mulch", "same"],
				["1,,3", "1,,3", "same"],
				["my  file", "my  file", "same"],
				["x,\ny", "x,\ny", "same"],
				["1,,3", "1,3", "unclear"],
				["my  file", "my file", "unclear"],
				["north, Gravel", "Gravel, north", "unclear"],
				["Gravel, Gravel", "Gravel", "unclear"],
				["x,\ny", "x, y", "unclear"],
				["north,south", "north, south", "unclear"],
				["north,", "north", "unclear"],
				["Gravel", "Stone", "other"],
			] as const)
				assert.equal(compareWords(w0(a), w0(b)), exp, `${a} vs ${b}`);
			const two = (p0: string, p1: string): Words[] => [
				{ part: "0", words: p0 },
				{ part: "1", words: p1 },
			];
			assert.equal(compareWords(two("a", "1,,3"), two("a", "1,3")), "unclear");
			assert.equal(compareWords(two("1,,3", "a"), two("1,3", "b")), "other");
			assert.equal(compareWords(two("a", "b"), [...w0("a"), ...w0("a")]), "other");
			const req = makeReq();
			const claudeH = makeHead({ program: "claude-code" });
			const withNote = makeRow(req, "answered", ["Gravel, north"], { originals: ["Gravel"] });
			assert.deepEqual(chatProof(claudeH, withNote), w0("Gravel"));
			assert.equal(chatProof(makeHead({ program: "pi" }), withNote), undefined);
			assert.equal(chatProof(claudeH, makeRow(req, "answered", ["Gravel"], { originals: [undefined] })), undefined);
			assert.equal(chatProof(claudeH, makeRow(req, "answered", ["Gravel"], { cut: true })), undefined);

			const w = w0("Gravel path (Recommended)");
			const keys: HcChatOutcome = { result: "accepted", why: "bridge", reason: "", way: "keys" };
			assert.deepEqual(mapHcChatOutcome(keys, undefined), { kind: "unknown" });
			assert.deepEqual(mapHcChatOutcome({ result: "accepted", why: "bridge", reason: "" }, undefined), {
				kind: "unknown",
			});
			assert.deepEqual(mapHcChatOutcome(keys, { answer: w, by: "" }), { kind: "taken", answer: w, by: "" });
			for (const why of ["bridge", "lost", "silent"] as const)
				assert.deepEqual(mapHcChatOutcome({ result: "unconfirmed", why, reason: "" }, undefined), {
					kind: "unknown",
				});
			const refusedCases = [
				["bridge", { kind: "unknown" }],
				["waits", { kind: "not_now", why: "waits" }],
				["not_live", { kind: "not_now", why: "not_live" }],
				["gone", { kind: "not_now", why: "waits" }],
				["too_long", { kind: "refused", why: "bad_answer" }],
				["guessed", { kind: "refused", why: "terminal" }],
				["read_only", { kind: "refused", why: "terminal" }],
				["other_session", { kind: "refused", why: "not_taken" }],
				["other_turn", { kind: "refused", why: "not_taken" }],
			] as const;
			for (const [why, exp] of refusedCases)
				assert.deepEqual(mapHcChatOutcome({ result: "refused", why, reason: "" }, undefined), exp);
			for (const s of [
				"Delete old beds",
				"Drop table",
				"force push",
				"rm -rf ./b",
				"rm -r a",
				"rm -f c",
				"Make it public",
				"Making the bucket public",
			])
				assert.equal(isRiskyByWords(s), true, s);
			for (const s of [
				"Gravel path",
				"Merge into main",
				"Grant admin access",
				"Run rm -i a",
				"Make tea. Public park.",
			])
				assert.equal(isRiskyByWords(s), false, s);
			assert.equal(isChoiceRisky("Stone border", "Remove production watering line."), true);
			assert.deepEqual(stripRecommended("Gravel path (Recommended)"), { label: "Gravel path", recommended: true });
			assert.deepEqual(stripRecommended("(Recommended) Cedar mulch"), { label: "Cedar mulch", recommended: true });
			assert.deepEqual(stripRecommended("Stone border"), { label: "Stone border", recommended: false });
			assert.ok(
				qOf("t1", makeReq({ id: "req_a" })) === qOf("t1", makeReq({ id: "call_b" })) &&
					qOf("t1", makeReq({ item: "i1" })) !== qOf("t1", makeReq({ item: "i2" })) &&
					qOf("t1", makeReq({ kind: "permission", item: "", id: "req_1" })) !==
						qOf("t1", makeReq({ kind: "permission", item: "", id: "req_2" })),
			);
		});
	});

	describe("Rule 4 table: every line and transition of stepQuestion", () => {
		const req = makeReq();
		const ref = { q: qOf("t1", req), address: "t1", lookup: lookupOfRequest(makeHead(), req) };
		const hReq = makeHead({ requests: [req] });
		const hCall = makeHead({ requests: [{ ...req, id: "call_1", rev: 2, freeText: false, decisions: [] }] });
		const hOther = makeHead({ requests: [makeReq({ id: "req_2", rev: 2, digest: "digest_other" })] });
		const hDone = makeHead({ state: "done" });
		const hPi = makeHead({ program: "pi", state: "done" });
		const hWork = makeHead({ state: "working" });
		const hEnd = makeHead({ link: "ended" });
		const hLost = makeHead({ link: "lost" });
		const hFail = makeHead({ link: "refused", problem: { code: "read_failed", text: "io" } });
		const hTerm = makeHead({ terminal: "1798149900001", state: "done" });
		const hSess = makeHead({ session: "sess-2", state: "done" });
		const hEarlier = makeHead({ earlierTurns: 2 });
		const at6 = (T0 + 6_000) as EpochMs;
		const oRow = [makeRow(req, "open")];
		const aRow = [makeRow(req, "answered", ["Stone border"], { at: at6 })];
		const noOrig = [makeRow(req, "answered", ["Stone border"], { at: at6, originals: [undefined] })];
		const cutRow = [makeRow(req, "answered", ["Stone border"], { at: at6, cut: true })];
		const cRow = [makeRow(req, "cancelled", [], { at: (T0 + 7_000) as EpochMs })];
		const dReq = makeReq({ id: "req_3", questions: [makeQ("X", "X?", [["Y", ""]])] });
		const dRow = [makeRow(dReq, "answered", ["Y"])];
		const iRow = [makeRow({ ...req, item: "item_other" }, "answered", ["Stone border"])];
		const OPEN: QuestionState = { kind: "open" };
		const STANDIN: QuestionState = { kind: "standin" };
		const UNK: QuestionState = { kind: "unknown" };
		const btw = (since: number): QuestionState => ({ kind: "between", since });
		const gone = (at: number): QuestionState => ({
			kind: "ended",
			ended: { q: ref.q, how: "gone", by: "", answer: [], at },
		});
		const ANS: QuestionState = {
			kind: "ended",
			ended: { q: ref.q, how: "answered", by: "", answer: w0("Stone border"), at: at6 },
		};
		const T1 = T0 + 1_000;
		const cases = [
			["L1: undefined head keeps open", OPEN, undefined, [], T0, OPEN],
			["L1: lost head past 10 s keeps between", btw(T0), hLost, [], T0 + 25_000, btw(T0)],
			["L1: read_failed restart -> unknown", undefined, hFail, [], T0, UNK],
			["L2: our real request live -> open", undefined, hReq, oRow, T0, OPEN],
			["L2: real request reopens ended gone", gone(T0), hReq, oRow, T0 + 4_000, OPEN],
			["L3: Claude Proof 2 live -> answered", OPEN, hDone, aRow, T0, ANS],
			["L3: Claude Proof 2 restart -> answered", undefined, hDone, aRow, T0, ANS],
			["L3: late Claude Proof 2 replaces ended gone", gone(T0), hDone, aRow, T0 + 11_000, ANS],
			["L4: another request under item -> gone", OPEN, hOther, oRow, T0, gone(T0)],
			["L4: Pi answered row has no chat proof -> gone", OPEN, hPi, aRow, T0, gone(T0 + 6_000)],
			["L4: Claude row without original -> gone", OPEN, hDone, noOrig, T0, gone(T0 + 6_000)],
			["L4: Claude cut row -> gone", OPEN, hDone, cutRow, T0, gone(T0 + 6_000)],
			["L4: cancelled row -> gone", btw(T0), makeHead(), cRow, T0, gone(T0 + 7_000)],
			["Stand-in: call_ alone -> standin", undefined, hCall, oRow, T0, STANDIN],
			["Stand-in: call_ replacing open -> between", OPEN, hCall, oRow, T0, btw(T0)],
			["Stand-in: call_ still live at 10 s -> standin", btw(T0), hCall, oRow, T0 + 10_000, STANDIN],
			["Stand-in: call_ does not reopen ended gone", gone(T0), hCall, oRow, T0 + 2_000, gone(T0)],
			["L4: terminal mismatch restart -> unknown", undefined, hTerm, aRow, T0, UNK],
			["L4: session mismatch restart -> unknown", undefined, hSess, aRow, T0, UNK],
			["L4: parts mismatch restart -> unknown", undefined, hDone, dRow, T0, UNK],
			["L4: other item same parts restart -> gone", undefined, hDone, iRow, T0, gone(T0)],
			["L5: done before row -> between", OPEN, hDone, oRow, T1, btw(T1)],
			["L5: absent at 9.999 s keeps between", btw(T1), hWork, oRow, T1 + 9_999, btw(T1)],
			["L6: absent at 10.000 s -> gone", btw(T1), makeHead(), oRow, T1 + 10_000, gone(T1 + 10_000)],
			["L6: terminal ended without proof -> gone", OPEN, hEnd, oRow, T0, gone(T0)],
			["L6: terminal ended with Claude proof -> answered", OPEN, hEnd, aRow, T0, ANS],
			["L6: earlierTurns>0 no row restart -> unknown", undefined, hEarlier, [], T0, UNK],
			["L0: ended answered immutable", ANS, hReq, oRow, T0, ANS],
		] as const;
		for (const [name, p, h, r, now, exp] of cases)
			it(name, () => assert.deepEqual(stepQuestion(p, ref, h, r, now), exp));
	});

	describe("Rules 1-8 end-to-end with real SQLite Store", () => {
		it("enforces Proof 1 (Pi record, Claude hook), Proof 2 (Claude keys), Pi ABA, and look/stored retention", async () => {
			const { clock, backend, source, snapshots, stop } = await startFollow([makeAgent("t1")]);
			const set = (snap: ThreadSnap) => backend.setThread("t1", snap);
			const keysAns = (snap: ThreadSnap) => async (): Promise<HcChatOutcome> => {
				set(snap);
				return { result: "accepted", why: "bridge", reason: "", way: "keys" };
			};

			const piReq = reqBy("pi");
			set(openSnap(piReq, { program: "pi" }));
			const qPi = openOf(snapshots, qOf("t1", piReq))!;
			backend.onAnswer = async () => ({ result: "accepted", why: "bridge", reason: "", way: "record" });
			const piSent = await source.send(qPi, [{ part: "0", choices: [], own: "1,,3" }], qPi.version, FAKE_CTX);
			assert.deepEqual(piSent, { kind: "taken", answer: w0("1,,3"), by: "phone" });
			set(ansSnap(piReq, ["1,3"], { program: "pi", state: "working" }));
			assert.deepEqual(
				allEnded(snapshots, qPi.q).map((e) => [e.how, e.by, e.answer]),
				[["answered", "phone", w0("1,,3")]],
			);

			const hookReq = reqBy("hook");
			set(openSnap(hookReq));
			const qHook = openOf(snapshots, qOf("t1", hookReq))!;
			backend.onAnswer = async () => {
				set(ansSnap(hookReq, ["1,,3"], { state: "working" }, { originals: [undefined] }));
				return { result: "accepted", why: "bridge", reason: "", way: "hook" };
			};
			const hookSent = await source.send(qHook, [{ part: "0", choices: [], own: "1,,3" }], qHook.version, FAKE_CTX);
			assert.deepEqual(hookSent, { kind: "taken", answer: w0("1,,3"), by: "phone" });
			const hookEnd = allEnded(snapshots, qHook.q).at(-1)!;
			assert.deepEqual([hookEnd.how, hookEnd.by, hookEnd.answer], ["answered", "phone", w0("1,,3")]);

			const kNoProof = reqBy("knp");
			set(openSnap(kNoProof));
			const qKnp = openOf(snapshots, qOf("t1", kNoProof))!;
			backend.onAnswer = keysAns(
				ansSnap(kNoProof, ["Stone border"], { state: "working" }, { originals: [undefined] }),
			);
			assert.deepEqual(await source.send(qKnp, ans0, qKnp.version, FAKE_CTX), { kind: "unknown" });

			// By keys: the question has the id of its call, and takes choices only.
			const kProof = reqBy("kp", { id: "call_kp", freeText: false });
			set(openSnap(kProof));
			const qKp = openOf(snapshots, qOf("t1", kProof))!;
			backend.onAnswer = async () => ({ result: "refused", why: "bridge", reason: "cursor moved" });
			assert.deepEqual(await source.send(qKp, ans0, qKp.version, FAKE_CTX), { kind: "refused", why: "not_taken" });
			backend.onAnswer = keysAns(ansSnap(kProof, ["Gravel path (Recommended)"], { state: "working" }));
			assert.deepEqual(await source.send(qKp, ans0, qKp.version, FAKE_CTX), {
				kind: "taken",
				answer: w0("Gravel path (Recommended)"),
				by: "",
			});
			backend.onAnswer = undefined;

			const ordReq = reqBy("ord");
			const qOrd = qOf("t1", ordReq);
			set(openSnap(ordReq));
			set({ head: makeHead({ requests: [ordReq] }), rows: [makeRow(ordReq, "answered", ["Stone border"])] });
			assert.equal(allEnded(snapshots, qOrd).length, 0);
			set(ansSnap(ordReq, ["Stone border"], { state: "working" }));
			assert.equal(allEnded(snapshots, qOrd).length, 1);

			const keep = makeReq({ item: "item_aba", digest: "dig_keep" });
			const del = makeReq({
				id: "req_del",
				rev: 2,
				item: "item_aba",
				digest: "dig_del",
				questions: [makeQ("D", "Delete?", [["Yes", ""]])],
			});
			set(openSnap(keep, { program: "pi" }));
			const qKeep = openOf(snapshots, qOf("t1", keep))!;
			set({ head: makeHead({ program: "pi", requests: [del] }), rows: [makeRow(keep, "open")] });
			assert.equal(allEnded(snapshots, qKeep.q)[0]?.how, "gone");
			source.stored?.([qKeep.q]);
			set(openSnap({ ...keep, id: "call_1", decisions: [], freeText: false }, { program: "pi" }));
			assert.equal(openOf(snapshots, qKeep.q), undefined);
			set(ansSnap(keep, ["Stone border"], { program: "pi", state: "working" }));
			assert.equal(allEnded(snapshots, qKeep.q).length, 1);
			assert.deepEqual(await look(source, qKeep.q, "t1", qKeep.lookup), { kind: "gone" });

			const gapReq = reqBy("gap");
			set(openSnap(gapReq));
			const qGap = openOf(snapshots, qOf("t1", gapReq))!;
			set({ head: makeHead({ state: "done" }), rows: [makeRow(gapReq, "open")] });
			await clock.advance(9_999);
			assert.equal(allEnded(snapshots, qGap.q).length, 0);
			await clock.advance(1);
			assert.equal(allEnded(snapshots, qGap.q)[0]?.how, "gone");
			source.stored?.([qGap.q]);
			for (const dt of [0, 20_000, 80_000]) {
				await clock.advance(dt);
				assert.deepEqual(await look(source, qGap.q, "t1", qGap.lookup), { kind: "gone" });
			}
			const fresh = createDialogsSource(undefined, { backend, clock });
			assert.deepEqual(await look(fresh, qGap.q, "t1", qGap.lookup), { kind: "open", q: qGap.q });
			await clock.advance(5_000);
			assert.deepEqual(await look(fresh, qGap.q, "t1", qGap.lookup), { kind: "open", q: qGap.q });
			await clock.advance(5_000);
			assert.deepEqual(await look(fresh, qGap.q, "t1", qGap.lookup), { kind: "gone" });
			await stop();
		});

		it("enforces Rules 5, 6 (restart/reopen), 7, 8, and Medium 3 on the real SQLite Store", async () => {
			const h = await createChordHarness();
			const realStore = h.host.hold(Store, {}, context);
			try {
				// Rule 5: offline end commits while desk is not ready and retries with same words on failure.
				const clock = new FakeClock(T0);
				const memB = new FakeDialogsBackend();
				let failEndOnce = true;
				const attempted: SyncEndedInput[] = [];
				const ac = new AbortController();
				const desk = new PhoneDesk({
					store: {
						...realStore,
						syncDesk: async (args, ctx) => {
							if (args.ended.length > 0) {
								attempted.push(...args.ended);
								if (failEndOnce) {
									failEndOnce = false;
									throw new Error("end write failed");
								}
							}
							return realStore.syncDesk(args, ctx);
						},
					},
					sources: [createDialogsSource(undefined, { backend: memB, clock })],
					clock,
					followAgents: async (cb, ctx) => {
						cb({ kind: "live", agents: [], total: 0 });
						await waitAbort(ctx.abortSignal);
					},
					runScoped: (signal, fn) => fn(withAbortSignal(signal, context) as unknown as Ctx),
				});
				const deskRun = desk.start(withAbortSignal(ac.signal, context));
				await desk.ready(context);
				desk.snapshotSync("si-1");
				await waitUntil(() => memB.agentsListener !== undefined, "agents listener attached");
				const memReq = reqBy("mem");
				const qMem = qOf("t_mem", memReq);
				memB.setAgents({ kind: "live", agents: [makeAgent("t_mem")] });
				memB.setThread("t_mem", openSnap(memReq));
				await desk.flushQuestions(context);
				memB.setAgents({ kind: "connecting" });
				memB.setThread("t_mem", ansSnap(memReq, ["Stone border"]));
				await waitUntil(() => attempted.length === 1, "first offline end attempt");
				assert.equal((await realStore.question({ q: qMem }, context))?.ended, null);
				await clock.advance(3_000);
				await waitUntil(() => attempted.length >= 2, "retried offline end attempt");
				assert.deepEqual((await realStore.question({ q: qMem }, context))?.ended?.answer, w0("Stone border"));
				ac.abort();
				await deskRun.catch(() => {});

				// Medium 3 + Rule 6 Case 4: only a real request reopens `gone` (in memory and SQLite, live and after restart).
				const m3Req = reqBy("m3");
				const callReq = { ...m3Req, id: "call_123", freeText: false, decisions: [] };
				const qM3 = qOf("t_m3", m3Req);
				const s1 = await startFollow([makeAgent("t_m3")]);
				s1.backend.setThread("t_m3", openSnap(m3Req));
				await syncOpen(realStore, openOf(s1.snapshots, qM3)!);
				s1.backend.setAgents({ kind: "live", agents: [] });
				s1.backend.setThread("t_m3", LOST_SNAP);
				await s1.clock.advance(30_000);
				const goneAt = allEnded(s1.snapshots, qM3)[0]!.at as EpochMs;
				assert.equal(allEnded(s1.snapshots, qM3)[0]?.how, "gone");
				await realStore.syncDesk(
					{
						live: true,
						open: [],
						ended: [{ source: "dialogs", q: qM3, how: "gone", by: "", answer: [], at: goneAt }],
						now: (T0 + 30_000) as EpochMs,
						refreshMs: 1_000,
					},
					context,
				);
				s1.backend.setAgents({ kind: "live", agents: [makeAgent("t_m3")] });
				s1.backend.setThread("t_m3", openSnap(callReq));
				assert.equal(openOf(s1.snapshots, qM3), undefined);
				s1.backend.setThread("t_m3", openSnap(m3Req));
				assert.equal(openOf(s1.snapshots, qM3)?.kind, "dialog");
				await s1.stop();
				const s2 = await startFollow([makeAgent("t_m3")]);
				s2.backend.setThread("t_m3", openSnap(callReq));
				const callQ = openOf(s2.snapshots, qM3)!;
				assert.ok(!callQ.real && !(await syncOpen(realStore, callQ, T0 + 35_000)).visible.some((v) => v.q === qM3));
				assert.equal((await realStore.question({ q: qM3 }, context))?.ended?.how, "gone");
				s2.backend.setThread("t_m3", openSnap(m3Req));
				const realQ = openOf(s2.snapshots, qM3)!;
				assert.ok(realQ.real && (await syncOpen(realStore, realQ, T0 + 40_000)).visible.some((v) => v.q === qM3));
				assert.equal((await realStore.question({ q: qM3 }, context))?.ended, null);
				await s2.stop();

				// Rule 6 Case 3: restart with shown questions whose agents are gone (30 s, and 10 min for restored unsure, from first good list).
				const [rGone, rUn] = [reqBy("rg"), reqBy("ru")];
				const [qGone, qUn] = [qOf("tg", rGone), qOf("tu", rUn)];
				const pi = await realStore.pi(context);
				await realStore.syncDesk(
					{
						live: true,
						open: [
							{
								source: "dialogs",
								q: qGone,
								address: "tg",
								at: T0 as EpochMs,
								real: true,
								lookup: lookupOfRequest(makeHead(), rGone),
								parts: [],
							},
							{
								source: "dialogs",
								q: qUn,
								address: "tu",
								at: T0 as EpochMs,
								real: true,
								lookup: lookupOfRequest(makeHead(), rUn),
								parts: [],
							},
						],
						ended: [],
						now: T0 as EpochMs,
						refreshMs: 1_000,
					},
					context,
				);
				const pUn = "p_00000000-0000-4000-8000-000000000099";
				await realStore.take(
					{ press: pUn, pi, q: qUn, signIn: "si", hash: "h", answers: ans0, at: T0 as EpochMs },
					context,
				);
				await realStore.step(
					{
						press: pUn,
						expectedRev: 1,
						op: { kind: "final", state: "unsure", why: "", by: "", answer: [], at: T0 as EpochMs },
					},
					context,
				);
				const rb = new FakeDialogsBackend();
				rb.loadState = async (ctx) => {
					const [shown, open] = await Promise.all([realStore.shown(ctx), realStore.open(ctx)]);
					return { shown, presses: open.map((p) => ({ q: p.q, address: p.address, sent: p.step === "sent" })) };
				};
				const re = await startFollow(undefined, rb);
				await re.clock.advance(800_000);
				assert.equal(allEnded(re.snapshots, qGone).length + allEnded(re.snapshots, qUn).length, 0);
				rb.setAgents({ kind: "live", agents: [] });
				await re.clock.settle(4);
				assert.ok(
					rb.openThreads.has("tg") && rb.openThreads.has("tu") && openOf(re.snapshots, qGone)?.quiet === true,
				);
				await re.clock.advance(29_999);
				assert.equal(allEnded(re.snapshots, qGone).length, 0);
				await re.clock.advance(1);
				assert.ok(
					allEnded(re.snapshots, qGone)[0]?.how === "gone" &&
						!rb.openThreads.has("tg") &&
						rb.openThreads.has("tu"),
				);
				await re.clock.advance(10 * 60_000 - 30_001);
				assert.ok(rb.openThreads.has("tu") && allEnded(re.snapshots, qUn).length === 0);
				await re.clock.advance(1);
				assert.ok(allEnded(re.snapshots, qUn)[0]?.how === "gone" && !rb.openThreads.has("tu"));
				await re.stop();

				// Rules 7 & 8 (`||=` slot computation & 10 s single-entry failure cap through unavailable).
				const req = makeReq();
				const f = await startFollow([makeAgent("t1"), makeAgent("t2")]);
				const last = () => f.snapshots.at(-1)!;
				f.backend.setThread("t1", openSnap(req));
				const q1 = last().open[0]!;
				f.backend.setThread("t2", {
					head: makeHead({ link: "lost", problem: { code: "no_core", text: "offline" } }),
					rows: [],
				});
				await f.clock.advance(25_000);
				assert.ok(last().ready && !last().noHc);
				f.backend.setThread("t2", { head: makeHead(), rows: [] });
				f.backend.setAgents({
					kind: "live",
					agents: [makeAgent("t1", { quiet: true }), makeAgent("t2"), makeAgent("t3")],
				});
				f.backend.setThread("t3", { head: makeHead(), rows: [] });
				assert.equal(openOf(f.snapshots, q1.q)?.quiet, true);
				const evT1 = (e: ThreadEvent) => f.backend.openThreads.get("t1")!(e);
				evT1({ kind: "drop" });
				assert.equal(last().ready, false);
				await f.clock.advance(11_000);
				assert.ok(last().ready && openOf(f.snapshots, q1.q)?.kind === "terminal");
				evT1({ kind: "unavailable" });
				await f.clock.advance(5_000);
				evT1({ kind: "drop" });
				assert.equal(last().ready, true);
				f.backend.setThread("t1", openSnap(req));
				evT1({ kind: "drop" });
				assert.equal(last().ready, false);
				await f.clock.advance(10_000);
				assert.equal(last().ready, true);
				f.backend.setAgents({ kind: "no_hc" });
				assert.ok(last().noHc && !last().ready);
				await f.stop();
			} finally {
				realStore.release();
				await h.close();
			}
		});

		it("enforces Rule 6 (between/sent/13-agents), placeholder 5 s, 16 KiB, temp-look ceiling, and zero-emit", async () => {
			const { clock, backend, source, snapshots, stop } = await startFollow([makeAgent("t1", { quiet: true })]);
			const set = (head: HcChatHead, rows: readonly HcChatRow[] = []) => backend.setThread("t1", { head, rows });

			const ph = reqBy("ph", {
				id: "question_1",
				item: "",
				summary: "Waiting",
				questions: [],
				decisions: [],
				freeText: false,
			});
			set(makeHead({ requests: [ph] }));
			await clock.advance(4_900);
			assert.equal(snapshots.at(-1)?.open.length, 0);
			await clock.advance(100);
			assert.ok(snapshots.at(-1)?.open[0]?.kind === "terminal" && snapshots.at(-1)?.open[0]?.quiet === true);
			for (const [kind, tool, arg] of [
				["permission", "Bash", "secret-cmd"],
				["auth", "AuthTool", "secret-tok"],
			] as const) {
				const r: HcChatRequest = { ...ph, id: `req_${kind}`, kind, summary: "", tool, arg };
				set(makeHead({ note: "private-note", requests: [r] }));
				const s = openOf(snapshots, qOf("t1", r))!;
				assert.ok(
					s.kind === "terminal" && s.note.length > 0 && !s.note.includes("private-note") && !s.note.includes(arg),
				);
			}
			const req = makeReq();
			backend.setThread(
				"t1",
				openSnap({ ...req, id: "call_0123456789abcdef0123456789abcdef", rev: 2, decisions: [] }),
			);
			const qCall = openOf(snapshots, qOf("t1", req))!;
			assert.equal(qCall.kind, "terminal");
			assert.deepEqual(await source.prepare(qCall, ans0, FAKE_CTX), { kind: "refused", why: "terminal" });

			const opts = ["A", "B", "C", "D"].map((p): readonly [string, string] => [p + "é".repeat(249), ""]);
			const fourReq = reqBy("size", {
				id: "req_size",
				questions: [0, 1, 2, 3].map((i) => makeQ(`H${i}`, `Q${i}`, opts, true)),
			});
			backend.setThread("t1", openSnap(fourReq));
			const qSize = openOf(snapshots, qOf("t1", fourReq))!;
			const rest = [1, 2, 3].map((i) => ({ part: String(i), choices: ["0"], own: null }));
			assert.deepEqual(
				await source.prepare(qSize, [{ part: "0", choices: [], own: "bad\x07" }, ...rest], FAKE_CTX),
				{ kind: "refused", why: "bad_answer" },
			);
			const pad = "€".repeat(700);
			const mkAns = (last: string) =>
				[pad, pad, pad, last].map((own, i) => ({ part: String(i), choices: ["0", "1", "2", "3"], own }));
			const selected = opts.map(([label]) => label);
			const wireLen = (last: string) => {
				const answers = [pad, pad, pad, last].map((custom_text, question_index) => ({
					question_index,
					selected,
					custom_text,
				}));
				return Buffer.byteLength(
					JSON.stringify({
						id: "c1",
						type: "request.respond",
						request_id: "req_size",
						digest: "dig_size",
						session: SESS,
						decision: "accept",
						answers,
					}),
				);
			};
			const rem = 16_384 - wireLen("x") + 1;
			const eur = Math.floor((rem - 900) / 2);
			const last = "€".repeat(eur) + "a".repeat(rem - 3 * eur);
			assert.equal(wireLen(last), 16_384);
			assert.deepEqual(await source.prepare(qSize, mkAns(last), FAKE_CTX), { kind: "ready" });
			assert.deepEqual(await source.prepare(qSize, mkAns(`${last}b`), FAKE_CTX), {
				kind: "refused",
				why: "bad_answer",
			});

			let active = 0;
			const gates: (() => void)[] = [];
			backend.onReadOnce = async () => {
				assert.ok(++active <= 2);
				await new Promise<void>((r) => gates.push(r));
				active--;
				return { head: makeHead({ state: "done" }), rows: [makeRow(fourReq, "cancelled")] };
			};
			const looks = ["t10", "t11", "t12"].map((addr) => look(source, qSize.q, addr, qSize.lookup));
			await clock.settle(4);
			assert.ok(gates.length >= 1 && gates.length <= 2);
			while (gates.length > 0) {
				gates.shift()!();
				await clock.settle(4);
			}
			assert.deepEqual(await Promise.all(looks), [{ kind: "gone" }, { kind: "gone" }, { kind: "gone" }]);
			backend.onReadOnce = undefined;

			const at = (a: string, s: ThreadSnap) => backend.setThread(a, s);
			const live = (agents: readonly HcAgent[]) => backend.setAgents({ kind: "live", agents });
			// Rule 6 Case 1: missing clock resets on return to needs-you, then expires `gone` at 30 s while unreadable.
			const rBtw = reqBy("btw");
			const qBtw = qOf("t_btw", rBtw);
			live([makeAgent("t_btw")]);
			at("t_btw", openSnap(rBtw));
			at("t_btw", { head: makeHead({ state: "done" }), rows: [makeRow(rBtw, "open")] });
			await clock.advance(3_000);
			at("t_btw", LOST_SNAP);
			live([]);
			await clock.advance(20_000);
			live([makeAgent("t_btw")]);
			await clock.advance(15_000);
			live([]);
			await clock.advance(29_999);
			assert.ok(backend.openThreads.has("t_btw") && allEnded(snapshots, qBtw).length === 0);
			await clock.advance(1);
			assert.ok(allEnded(snapshots, qBtw)[0]?.how === "gone" && !backend.openThreads.has("t_btw"));

			// Rule 6 Case 2: agent closes with press `sent` -> watched 10 min (proof ends `answered`; else `gone` at 10 min).
			const [rS1, rS2] = [reqBy("s1"), reqBy("s2")];
			const [qS1, qS2] = [qOf("ts1", rS1), qOf("ts2", rS2)];
			live([makeAgent("ts1"), makeAgent("ts2")]);
			at("ts1", openSnap(rS1));
			at("ts2", openSnap(rS2));
			source.presses?.([
				{ q: qS1, address: "ts1", sent: true },
				{ q: qS2, address: "ts2", sent: true },
			]);
			at("ts1", LOST_SNAP);
			at("ts2", LOST_SNAP);
			live([]);
			await clock.advance(5 * 60_000);
			assert.ok(
				backend.openThreads.has("ts1") && backend.openThreads.has("ts2") && allEnded(snapshots, qS1).length === 0,
			);
			at("ts1", ansSnap(rS1, ["Stone border"]));
			await clock.settle(2);
			assert.deepEqual(allEnded(snapshots, qS1)[0]?.answer, w0("Stone border"));
			assert.equal(backend.openThreads.has("ts1"), false);
			await clock.advance(5 * 60_000 - 1);
			assert.equal(allEnded(snapshots, qS2).length, 0);
			await clock.advance(1);
			assert.ok(allEnded(snapshots, qS2)[0]?.how === "gone" && !backend.openThreads.has("ts2"));
			source.presses?.([]);

			// Rule 6 Case 5: 13 waiting agents -> max 12, open press gets priority, closed agent ends `gone` at 30 s.
			const id = (i: number) => `a${String(i).padStart(2, "0")}`;
			const thirteen = Array.from({ length: 13 }, (_, i) => makeAgent(id(i), { since: (T0 + i) as EpochMs }));
			live(thirteen);
			assert.ok(backend.openThreads.size <= 12 && backend.openThreads.size > 0);
			const un = thirteen.find((x) => !backend.openThreads.has(x.address))!;
			assert.ok(un);
			for (const a of backend.openThreads.keys()) at(a, { head: makeHead({ state: "working" }), rows: [] });
			const rUn = reqBy("a_un");
			backend.snaps.set(un.address, openSnap(rUn));
			source.presses?.([{ q: qOf(un.address, rUn), address: un.address, sent: false }]);
			await clock.settle(2);
			assert.ok(
				backend.openThreads.size <= 12 &&
					backend.openThreads.has(un.address) &&
					openOf(snapshots, qOf(un.address, rUn))?.kind === "dialog",
			);
			source.presses?.([]);
			at(un.address, LOST_SNAP);
			live(thirteen.filter((x) => x.address !== un.address));
			await clock.advance(30_000);
			assert.equal(allEnded(snapshots, qOf(un.address, rUn))[0]?.how, "gone");
			assert.ok(!backend.openThreads.has(un.address) && backend.openThreads.size <= 12);

			const quietAddr = [...backend.openThreads.keys()][0]!;
			const before = snapshots.length;
			const rows: HcChatRow[] = [];
			for (let t = 2; t <= 31; t++) {
				rows.unshift({
					key: `${t}|m_${t}`,
					n: t,
					at: (T0 + t) as EpochMs,
					cut: false,
					item: { kind: "message", text: `t${t}` },
				});
				at(quietAddr, { head: makeHead({ turn: t, state: "working" }), rows: [...rows] });
			}
			assert.equal(snapshots.length, before);
			await stop();
		});

		it("keeps last known agent metadata when omitted and defaults unknown agents to quiet", async () => {
			const h = await createChordHarness();
			const realStore = h.host.hold(Store, {}, context);
			try {
				const aQ = makeAgent("tq", { title: "helper", space: "Garden", quiet: true });
				const aL = makeAgent("tl", { title: "boss", space: "Ops", quiet: false });
				const [rQ, rL, rU] = [reqBy("mq"), reqBy("ml"), reqBy("mu")];
				const [qQ, qL, qU] = [qOf("tq", rQ), qOf("tl", rL), qOf("tu", rU)];
				await syncOpen(realStore, { q: qU, address: "tu", lookup: lookupOfRequest(makeHead(), rU), parts: [] });
				const b = new FakeDialogsBackend();
				b.loadState = async (ctx) => ({ shown: await realStore.shown(ctx), presses: [] });
				const f = await startFollow([aQ, aL], b);
				b.setThread("tq", openSnap(rQ));
				b.setThread("tl", openSnap(rL));
				b.setThread("tu", openSnap(rU));
				b.setThread("tl", LOST_SNAP);
				b.setAgents({
					kind: "live",
					agents: [aQ, makeAgent("tl", { title: "renamed", space: "Ops2", quiet: true })],
				});
				await f.clock.settle(4);
				const tlLost = openOf(f.snapshots, qL)!;
				assert.deepEqual(
					[tlLost.from, tlLost.space, tlLost.quiet, tlLost.kind],
					["renamed", "Ops2", true, "terminal"],
				);
				b.setAgents({ kind: "live", agents: [] });
				b.setThread("tl", openSnap(rL));
				await f.clock.settle(4);
				const sq = openOf(f.snapshots, qQ)!;
				const sl = openOf(f.snapshots, qL)!;
				const su = openOf(f.snapshots, qU)!;
				assert.deepEqual([sq.from, sq.space, sq.quiet], ["helper", "Garden", true]);
				assert.deepEqual([sl.from, sl.space, sl.quiet, sl.kind], ["renamed", "Ops2", true, "dialog"]);
				assert.equal(su.quiet, true);
				await f.stop();
			} finally {
				realStore.release();
				await h.close();
			}
		});

		it("keeps 10 min watch from press send time after press becomes unsure", async () => {
			const { clock, backend, source, snapshots, stop } = await startFollow([makeAgent("tu1"), makeAgent("tu2")]);
			const [r1, r2] = [reqBy("u1"), reqBy("u2")];
			const [q1, q2] = [qOf("tu1", r1), qOf("tu2", r2)];
			backend.setThread("tu1", openSnap(r1));
			backend.setThread("tu2", openSnap(r2));
			await clock.advance(2 * 60_000);
			source.presses?.([
				{ q: q1, address: "tu1", sent: true },
				{ q: q2, address: "tu2", sent: true },
			]);
			await clock.advance(3 * 60_000);
			backend.setThread("tu1", LOST_SNAP);
			backend.setThread("tu2", LOST_SNAP);
			backend.setAgents({ kind: "live", agents: [] });
			await clock.advance(60_000);
			source.presses?.([]);
			await clock.advance(60_000);
			assert.ok(backend.openThreads.has("tu1") && backend.openThreads.has("tu2"));
			backend.setThread("tu1", ansSnap(r1, ["Stone border"]));
			await clock.settle(2);
			assert.deepEqual(allEnded(snapshots, q1)[0]?.answer, w0("Stone border"));
			await clock.advance(5 * 60_000 - 1);
			assert.equal(allEnded(snapshots, q2).length, 0);
			await clock.advance(1);
			assert.ok(allEnded(snapshots, q2)[0]?.how === "gone" && !backend.openThreads.has("tu2"));
			await stop();
		});

		it("yields unreadable chat slots to untried waiting agents for 13 and 25 waiting", async () => {
			const runCase = async (total: number, badSet: readonly number[], budgetMs: number) => {
				const bad = new Set(badSet);
				const ids = Array.from({ length: total }, (_, i) => `w${String(i).padStart(2, "0")}`);
				const reqs = new Map(ids.map((a) => [a, reqBy(`m5_${total}_${badSet.length}_${a}`)]));
				const f = await startFollow();
				for (const a of ids)
					f.backend.snaps.set(a, bad.has(Number(a.slice(1))) ? LOST_SNAP : openSnap(reqs.get(a)!));
				const remaining = new Map(ids.map((a, i) => [a, makeAgent(a, { since: (T0 + i) as EpochMs })]));
				const seen = new Set<string>();
				f.backend.setAgents({ kind: "live", agents: [...remaining.values()] });
				await f.clock.settle(4);
				const wantReadable = total - bad.size;
				let elapsed = 0;
				for (let step = 0; seen.size < wantReadable && elapsed <= budgetMs && step < 20; step++) {
					const open = f.snapshots.at(-1)!.open.filter((q) => q.kind === "dialog");
					for (const q of open) seen.add(q.address);
					if (seen.size >= wantReadable) break;
					if (open.length === 12) {
						for (const q of open) {
							f.backend.setThread(q.address, ansSnap(reqs.get(q.address)!, ["Gravel path (Recommended)"]));
							remaining.delete(q.address);
						}
						f.backend.setAgents({ kind: "live", agents: [...remaining.values()] });
						await f.clock.settle(4);
						continue;
					}
					await f.clock.advance(10_000);
					elapsed += 10_000;
				}
				assert.equal(seen.size, wantReadable, `total=${total} bad=${badSet.join(",")}`);
				assert.ok(
					elapsed <= budgetMs,
					`elapsed ${elapsed} > ${budgetMs} for total=${total} bad=${badSet.join(",")}`,
				);
				assert.ok(f.backend.openThreads.size <= 12 && f.snapshots.at(-1)!.ready);
				await f.stop();
			};
			await runCase(13, [0], 10_000);
			await runCase(13, [0, 1, 2], 10_000);
			await runCase(25, [0], 10_000);
			await runCase(25, [0, 1, 2], 10_000);
			await runCase(25, [0, 12, 13], 30_000);
			// Failure mark stays across provider reload (before/after cap) and on retained slots, reassigning only on a good list.
			const thirteen = Array.from({ length: 13 }, (_, i) => makeAgent(`r${i}`, { since: (T0 + i) as EpochMs }));
			for (const mode of ["reloadBefore", "reloadAfter", "reappeared"] as const) {
				const f = await startFollow();
				for (const [i, a] of thirteen.entries())
					f.backend.snaps.set(a.address, i === 0 ? LOST_SNAP : openSnap(reqBy(`m1_${mode}_${i}`)));
				f.backend.setAgents({ kind: "live", agents: thirteen.slice(0, 12) });
				if (mode === "reloadBefore") f.backend.setAgents({ kind: "connecting" });
				await f.clock.advance(12_000);
				if (mode === "reloadBefore")
					assert.ok(f.backend.openThreads.has("r0") && !f.backend.openThreads.has("r12"));
				if (mode === "reloadAfter") f.backend.setAgents({ kind: "absent" });
				if (mode === "reappeared") {
					f.backend.setThread("r0", openSnap(reqBy("reap")));
					f.backend.setThread("r0", LOST_SNAP);
					f.backend.setAgents({ kind: "live", agents: thirteen.slice(1, 12) });
					await f.clock.advance(11_000);
				}
				f.backend.setAgents({ kind: "live", agents: thirteen });
				await f.clock.settle(4);
				const dialogs = f.snapshots.at(-1)!.open.filter((q) => q.kind === "dialog");
				assert.ok(
					f.backend.openThreads.has("r12") &&
						f.backend.openThreads.size <= 12 &&
						f.snapshots.at(-1)!.ready &&
						dialogs.length === 12,
					mode,
				);
				await f.stop();
			}
			// Open press keeps an unreadable slot from yielding.
			const f = await startFollow();
			const ag = Array.from({ length: 13 }, (_, i) =>
				makeAgent(`p${String(i).padStart(2, "0")}`, { since: (T0 + i) as EpochMs }),
			);
			for (const a of ag)
				f.backend.snaps.set(a.address, a.address === "p00" ? LOST_SNAP : openSnap(reqBy(`op_${a.address}`)));
			f.backend.setAgents({ kind: "live", agents: ag });
			f.source.presses?.([{ q: "q_keep", address: "p00", sent: true }]);
			await f.clock.advance(15_000);
			assert.ok(f.backend.openThreads.has("p00") && f.backend.openThreads.size <= 12);
			await f.stop();
		});

		it("stays starting without ending shown questions when agent provider is absent or reloading", async () => {
			const h = await createChordHarness();
			const realStore = h.host.hold(Store, {}, context);
			const clock = new FakeClock(T0);
			const b = new FakeDialogsBackend();
			let setDeskAgents!: (s: {
				readonly kind: "absent" | "connecting" | "live";
				readonly agents: [];
				readonly total: 0;
			}) => void;
			const ac = new AbortController();
			const desk = new PhoneDesk({
				store: realStore,
				sources: [createDialogsSource(undefined, { backend: b, clock })],
				clock,
				followAgents: async (cb, ctx) => {
					setDeskAgents = cb;
					cb({ kind: "live", agents: [], total: 0 });
					await waitAbort(ctx.abortSignal);
				},
				runScoped: (signal, fn) => fn(withAbortSignal(signal, context) as unknown as Ctx),
			});
			const run = desk.start(withAbortSignal(ac.signal, context));
			try {
				await desk.ready(context);
				desk.snapshotSync("si");
				await waitUntil(() => b.agentsListener !== undefined, "m6 agents listener");
				const r = reqBy("m6");
				const q = qOf("tm6", r);
				const liveA = [makeAgent("tm6")];
				b.setAgents({ kind: "live", agents: liveA });
				b.setThread("tm6", openSnap(r));
				assert.equal((await desk.snapshot("si", context)).questions[0]?.q, q);
				for (const [srcKind, deskKind] of [
					["absent", "live"],
					["live", "absent"],
					["connecting", "connecting"],
				] as const) {
					b.setAgents(srcKind === "live" ? { kind: "live", agents: liveA } : { kind: srcKind });
					setDeskAgents({ kind: deskKind, agents: [], total: 0 });
					await clock.advance(60_000);
					const snap = await desk.snapshot("si", context);
					assert.equal(snap.state, "starting", `src=${srcKind} desk=${deskKind}`);
					assert.equal(b.openThreads.has("tm6"), true);
					assert.equal((await realStore.question({ q }, context))?.ended, null);
				}
				b.setAgents({ kind: "live", agents: liveA });
				setDeskAgents({ kind: "live", agents: [], total: 0 });
				const back = await desk.snapshot("si", context);
				assert.ok(back.state === "live" && back.questions[0]?.q === q && back.ended.length === 0);
			} finally {
				ac.abort();
				await run.catch(() => {});
				realStore.release();
				await h.close();
			}
		});

		it("renews 30 s watch on fresh real request revision while missing but not on unrelated head fields, cached head, or stand-in", async () => {
			const agent = makeAgent("far/t1", { quiet: true });
			const r = reqBy("renew");
			const q = qOf("far/t1", r);
			const { clock, backend, snapshots, stop } = await startFollow([agent]);
			backend.setThread("far/t1", openSnap(r));
			backend.setAgents({ kind: "live", agents: [] });
			await clock.advance(29_000);
			backend.setThread("far/t1", openSnap({ ...r, rev: 2 }));
			await clock.advance(25_000);
			backend.setThread("far/t1", openSnap({ ...r, rev: 3 }));
			await clock.advance(7_000);
			backend.setAgents({ kind: "live", agents: [agent] });
			assert.ok(openOf(snapshots, q)?.kind === "dialog" && allEnded(snapshots, q).length === 0);

			backend.setAgents({ kind: "live", agents: [] });
			await clock.advance(15_000);
			backend.setThread("far/t1", openSnap({ ...r, rev: 3 }, { commandWaits: true }));
			await clock.advance(5_000);
			backend.openThreads.get("far/t1")!({ kind: "snap", snap: openSnap({ ...r, rev: 4 }), cachedHead: true });
			backend.setAgents({ kind: "live", agents: [] });
			await clock.advance(5_000);
			backend.setThread("far/t1", openSnap({ ...r, rev: 4 }, { commandWaits: false }));
			backend.setThread("far/t1", openSnap({ ...r, id: "call_1", rev: 5, freeText: false, decisions: [] }));
			await clock.advance(5_000);
			assert.ok(allEnded(snapshots, q)[0]?.how === "gone" && !backend.openThreads.has("far/t1"));
			await stop();
		});
	});

	describe("Rule 8: real Chord DialogThread and real-process stop/timeout/reload during rows.watch", () => {
		it("follows threads, delivers via HcChatDesk with keys + Proof 2, looks up outside pool, and propagates failed reads", async () => {
			const [reqChord, reqOut] = [reqBy("chord"), reqBy("out")];
			const h = await createChordHarness({ failFirstT5: true, answerReq: reqChord });
			const abort = new AbortController();
			const snapshots: SourceSnapshot[] = [];
			const root = <T>(fn: (c: Ctx) => Promise<T>, sig?: AbortSignal) =>
				h.host.root(fn, sig ? withAbortSignal(sig, context) : context);
			try {
				const followDone = root((c) => h.dialogsSource.follow((s) => snapshots.push(s), c), abort.signal);
				h.setOverview({ kind: "live", machines: [], agents: [makeAgent("t5")] });
				await waitUntil(() => h.headSetters.has("t5"), "t5 head setter");
				h.pushRows("t5", [makeRow(reqChord, "open")]);
				h.headSetters.get("t5")!(makeHead({ requests: [reqChord] }));
				await waitUntil(() => (snapshots.at(-1)?.open.length ?? 0) > 0, "t5 question open");
				const q = snapshots.at(-1)!.open[0]!;
				assert.deepEqual(await root((c) => h.dialogsSource.send(q, ans0, q.version, c)), {
					kind: "taken",
					answer: w0("Gravel path (Recommended)"),
					by: "",
				});
				assert.deepEqual(h.deskCalls[0]?.answer.answers, [
					{ question: 0, selected: ["Gravel path (Recommended)"], text: null },
				]);
				h.pushRows("t8", [makeRow(reqOut, "answered", ["Stone border"])]);
				const qOut = qOf("t8", reqOut);
				const lk = lookupOfRequest(makeHead(), reqOut);
				const lookP = root((c) => h.dialogsSource.look({ q: qOut, address: "t8", lookup: lk }, c));
				await waitUntil(() => h.headSetters.has("t8"), "t8 head setter");
				h.headSetters.get("t8")!(makeHead({ state: "done", waitsFor: "" }));
				assert.deepEqual(await lookP, { kind: "answered", answer: w0("Stone border"), by: "" });
				await assert.rejects(() =>
					root((c) => h.dialogsSource.look({ q: qOut, address: "t_fail", lookup: lk }, c)),
				);
				abort.abort();
				await followDone.catch(() => {});
			} finally {
				await h.close();
			}
		});

		it("produces zero unhandledRejection on stop, time limit, and reload during rows.watch in a real Node 26 process", async () => {
			const args = [
				"--disable-warning=ExperimentalWarning",
				"--import",
				"@earendil-works/pi-roam/v1/testing/register",
				"--unhandled-rejections=throw",
				fileURLToPath(import.meta.url),
			];
			await execFileAsync(process.execPath, args, {
				env: { ...process.env, PHONE_DESK_WATCH_CHILD: "1" },
				timeout: 30_000,
			});
		});
	});
}
