// SQLite store of the phone desk (tables v1, local contract v2): Pi name, persisted questions, rev-checked presses, and atomic `syncDesk`.

import { randomBytes } from "node:crypto";
import {
	and,
	arr,
	bool,
	EpochMs,
	eq,
	type FacetHost,
	gt,
	int,
	type JsonValue,
	json,
	lit,
	lt,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	query,
	type Reference,
	type Schema,
	type Static,
	str,
	type TableOf,
	type Tx,
	union,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { settleConfirmed } from "./decide.ts";
import { phoneDeskPlugin } from "./plugin.ts";
import {
	AnswerSchema,
	compareWords,
	ENDED_KEEP_MS,
	ENDED_MAX,
	type Ended,
	FinalPressStateSchema,
	mergeBy,
	PRESS_FINAL_SHOW_MS,
	type PressBy,
	PressBySchema,
	PressStateSchema,
	type PressWord,
	QUESTIONS_MAX,
	reconstructOriginalWords,
	SourcePartSchema,
	sameAnswers,
	sameJson,
	sameSourceParts,
	WIRE_VERSION,
	type Words,
	WordsSchema,
} from "./wire.ts";

const PressStepSchema = oneOf("written", "sent", "final");
export type PressStep = Static<typeof PressStepSchema>;

// Chord schemas have no recursive JsonValue helper; all values written to `lookup` are strict JsonValue.
const LookupSchema = unknown() as Schema<JsonValue>;
const EndedFields = { how: oneOf("answered", "gone"), by: PressBySchema, answer: arr(WordsSchema), at: EpochMs };
const EndedInfoSchema = obj(EndedFields);
const SyncOpenSchema = obj({
	source: str(),
	q: str(),
	address: str(),
	at: EpochMs,
	real: bool(),
	lookup: LookupSchema,
	parts: arr(SourcePartSchema),
});
const SyncEndedSchema = obj({ source: str(), q: str(), ...EndedFields });
export type SyncOpenInput = Static<typeof SyncOpenSchema>;
export type SyncEndedInput = Static<typeof SyncEndedSchema>;

const QScalars = {
	q: str(),
	source: str(),
	address: str(),
	shown: bool(),
	wasShown: bool(),
	unsure: bool(),
	endedAt: EpochMs,
	seenAt: EpochMs,
};
const KnownQuestionSchema = obj({
	...QScalars,
	lookup: LookupSchema,
	parts: arr(SourcePartSchema),
	ended: nullable(EndedInfoSchema),
});
export type KnownQuestion = Static<typeof KnownQuestionSchema>;

const PubPressScalars = { press: str(), q: str(), signIn: str(), rev: int(), open: bool(), why: str(), at: EpochMs };
const PubPressJson = { state: PressStateSchema, by: PressBySchema, answer: arr(WordsSchema) };
const PScalars = {
	...PubPressScalars,
	seq: int(),
	pi: str(),
	source: str(),
	hash: str(),
	address: str(),
	sentWhy: str(),
	waitSince: opt(EpochMs),
	tries: int(),
	retryAt: opt(EpochMs),
};
const StoredPressSchema = obj({
	...PScalars,
	...PubPressJson,
	lookup: LookupSchema,
	answers: arr(AnswerSchema),
	originalWords: arr(WordsSchema),
	step: PressStepSchema,
});
export type StoredPress = Static<typeof StoredPressSchema>;

const PublishedPressRowSchema = obj({ ...PubPressScalars, ...PubPressJson });
export type PublishedPressRow = Static<typeof PublishedPressRowSchema>;
const SyncDeskResultSchema = obj({
	visible: arr(obj({ source: str(), q: str(), open: bool(), unsure: bool() })),
	ended: arr(obj({ q: str(), ...EndedFields })),
	presses: arr(PublishedPressRowSchema),
});
export type SyncDeskResult = Static<typeof SyncDeskResultSchema>;

const TakeInputSchema = obj({
	press: str(),
	pi: str(),
	q: str(),
	signIn: str(),
	hash: str(),
	answers: arr(AnswerSchema),
	at: EpochMs,
});
const TakeResultSchema = union([
	obj({ kind: lit("created"), row: StoredPressSchema }),
	obj({ kind: lit("existing"), row: StoredPressSchema }),
	obj({ kind: lit("conflict") }),
]);
export type TakeResult = Static<typeof TakeResultSchema>;

const StepOpSchema = union([
	obj({ kind: lit("sent"), address: str(), lookup: LookupSchema, originalWords: opt(arr(WordsSchema)) }),
	obj({ kind: lit("written_wait"), at: EpochMs, retryAt: EpochMs }),
	obj({ kind: lit("sent_why"), sentWhy: str() }),
	obj({
		kind: lit("final"),
		state: FinalPressStateSchema,
		why: str(),
		by: PressBySchema,
		answer: arr(WordsSchema),
		at: EpochMs,
	}),
]);
export type StepOp = Static<typeof StepOpSchema>;
const StepResultSchema = union([
	obj({ kind: lit("ok"), row: StoredPressSchema }),
	obj({ kind: lit("stale"), row: nullable(StoredPressSchema) }),
]);
export type StepResult = Static<typeof StepResultSchema>;

/** Local store contract, once per server (v2: `syncDesk.live`, `syncOpen.real`, `shown`). */
export const Store = phoneDeskPlugin.local("store", {
	version: 2,
	params: {},
	members: {
		pi: method(undefined, str()),
		getPress: method(obj({ press: str() }), nullable(StoredPressSchema)),
		open: method(undefined, arr(StoredPressSchema)),
		openForQ: method(obj({ q: str() }), arr(StoredPressSchema)),
		recentFinal: method(obj({ since: EpochMs }), arr(PublishedPressRowSchema)),
		question: method(obj({ q: str() }), nullable(KnownQuestionSchema)),
		shown: method(undefined, arr(KnownQuestionSchema)),
		syncDesk: method(
			obj({ live: bool(), open: arr(SyncOpenSchema), ended: arr(SyncEndedSchema), now: EpochMs, refreshMs: int() }),
			SyncDeskResultSchema,
		),
		take: method(TakeInputSchema, TakeResultSchema),
		step: method(obj({ press: str(), expectedRev: int(), op: StepOpSchema }), StepResultSchema),
		prune: method(obj({ before: EpochMs })),
	},
});

/** Store methods consumed by `PhoneDesk`, `VisibleView`, and delivery loops. */
export type DeskStore = Omit<Reference<typeof Store>, "state" | "retry" | "release">;

const j1 = <S extends Schema<unknown>>(s: S) => json(s, { version: 1 });
const Meta = phoneDeskPlugin.table("meta", { version: 1, columns: { key: str(), value: str() }, key: ["key"] });
const KnownQuestions = phoneDeskPlugin.table("questions", {
	version: 1,
	columns: {
		...QScalars,
		lookup: j1(LookupSchema),
		parts: j1(arr(SourcePartSchema)),
		ended: j1(nullable(EndedInfoSchema)),
	},
	key: ["q"],
	indexes: { by_seen_at: ["seenAt", "q"], by_shown: ["shown", "q"], by_ended_at: ["endedAt", "q"] },
});
const Presses = phoneDeskPlugin.table("presses", {
	version: 1,
	columns: {
		...PScalars,
		lookup: j1(LookupSchema),
		answers: j1(arr(AnswerSchema)),
		originalWords: j1(arr(WordsSchema)),
		step: j1(PressStepSchema),
		state: j1(PressStateSchema),
		by: j1(PressBySchema),
		answer: j1(arr(WordsSchema)),
	},
	key: ["press"],
	indexes: { by_open: ["open", "seq"], by_final_at: ["open", "at", "press"], by_q: ["open", "q", "seq"] },
});

type Tables = {
	readonly meta: TableOf<typeof Meta>;
	readonly questions: TableOf<typeof KnownQuestions>;
	readonly presses: TableOf<typeof Presses>;
};

const ZERO_MS = 0 as EpochMs;
const byOpenQuery = query(Presses)
	.where((r) => eq(r.open, true))
	.orderBy((r) => r.seq, "asc");
const byShownQuery = query(KnownQuestions).where((r) => eq(r.shown, true));
const openForQQuery = (q: string) =>
	query(Presses)
		.where((r) => and(eq(r.open, true), eq(r.q, q)))
		.orderBy((r) => r.seq, "asc");
const recentFinalQuery = (since: EpochMs) =>
	query(Presses)
		.where((r) => and(eq(r.open, false), gt(r.at, since)))
		.orderBy((r) => r.at, "asc")
		.orderBy((r) => r.press, "asc");
const recentEndedQuery = (cutoff: EpochMs) =>
	query(KnownQuestions)
		.where((r) => gt(r.endedAt, cutoff))
		.orderBy((r) => r.endedAt, "asc")
		.orderBy((r) => r.q, "asc");
const byTimeQ = (a: { readonly at: number; readonly q: string }, b: { readonly at: number; readonly q: string }) =>
	a.at - b.at || (a.q < b.q ? -1 : a.q > b.q ? 1 : 0);

/** Converts a stored or projected press row to its wire `PressWord`. */
export const wirePressOf = ({ press, q, state, why, by, answer, at }: PublishedPressRow): PressWord => ({
	v: WIRE_VERSION,
	press,
	q,
	state,
	why,
	by,
	answer,
	at,
});
const pubRow = ({ press, q, signIn, rev, open, state, why, by, answer, at }: StoredPress): PublishedPressRow => ({
	press,
	q,
	signIn,
	rev,
	open,
	state,
	why,
	by,
	answer,
	at,
});
const makeQuestion = (q: string, source: string, seenAt: EpochMs, o?: Partial<KnownQuestion>): KnownQuestion => ({
	q,
	source,
	address: "",
	lookup: null,
	parts: [],
	shown: false,
	wasShown: false,
	unsure: false,
	ended: null,
	endedAt: ZERO_MS,
	seenAt,
	...o,
});

/** Serves `Store` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const t: Tables = { meta: self.table(Meta), questions: self.table(KnownQuestions), presses: self.table(Presses) };
		return {
			pi: (ctx) => self.tx((tx) => ensurePi(tx, t.meta), ctx),
			getPress: ({ press }, ctx) => self.tx(async (tx) => (await tx.get(t.presses, { press })) ?? null, ctx),
			open: (ctx) => self.tx((tx) => collect(tx.rows(t.presses, byOpenQuery)), ctx),
			openForQ: ({ q }, ctx) => self.tx((tx) => collect(tx.rows(t.presses, openForQQuery(q))), ctx),
			recentFinal: ({ since }, ctx) =>
				self.tx(async (tx) => (await collect(tx.rows(t.presses, recentFinalQuery(since)))).map(pubRow), ctx),
			question: ({ q }, ctx) => self.tx(async (tx) => (await tx.get(t.questions, { q })) ?? null, ctx),
			shown: (ctx) => self.tx((tx) => collect(tx.rows(t.questions, byShownQuery)), ctx),
			syncDesk: (input, ctx) => self.tx((tx) => runSyncDesk(tx, t, input), ctx),
			take: (input, ctx) => self.tx((tx) => runTake(tx, t, input), ctx),
			step: (input, ctx) => self.tx((tx) => runStep(tx, t, input), ctx),
			prune: ({ before }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(t.presses, (r) => and(eq(r.open, false), lt(r.at, before)));
					tx.deleteWhere(t.questions, (r) => and(eq(r.shown, false), lt(r.seenAt, before)));
					return null;
				}, ctx),
		};
	});
}

async function ensurePi(tx: Tx, meta: Tables["meta"]): Promise<string> {
	const found = await tx.get(meta, { key: "pi" });
	if (found !== undefined) return found.value;
	const value = `pi_${randomBytes(6).toString("hex")}`;
	tx.put(meta, { key: "pi", value });
	return value;
}

function recordAnswered(
	tx: Tx,
	questions: Tables["questions"],
	existing: KnownQuestion | undefined,
	a: { q: string; source: string; answer: Words[]; by: PressBy; at: EpochMs; now: EpochMs; cutoff: EpochMs },
): KnownQuestion | undefined {
	const ended = { how: "answered" as const, by: a.by, answer: a.answer, at: a.at };
	if (existing === undefined) {
		if (a.at <= a.cutoff) return undefined;
		const next = makeQuestion(a.q, a.source, a.now, { ended, endedAt: a.at });
		tx.put(questions, next);
		return next;
	}
	if (existing.ended?.how !== "answered") {
		const patch = { shown: false, unsure: false, ended, endedAt: a.at };
		tx.update(questions, { q: a.q }, patch);
		return { ...existing, ...patch };
	}
	const nextBy =
		compareWords(existing.ended.answer, a.answer) === "same" ? mergeBy(existing.ended.by, a.by) : existing.ended.by;
	if (!existing.shown && !existing.unsure && nextBy === existing.ended.by) return undefined;
	const patch = { shown: false, unsure: false, ended: { ...existing.ended, by: nextBy } };
	tx.update(questions, { q: a.q }, patch);
	return { ...existing, ...patch };
}

async function runSyncDesk(
	tx: Tx,
	t: Tables,
	{
		live,
		open,
		ended,
		now,
		refreshMs,
	}: { live: boolean; open: SyncOpenInput[]; ended: SyncEndedInput[]; now: EpochMs; refreshMs: number },
): Promise<SyncDeskResult> {
	// Chord `tx.rows()` reads the pre-commit snapshot; overlay this transaction's writes onto row scans.
	const written = new Map<string, KnownQuestion>();
	const getQ = async (q: string) => written.get(q) ?? (await tx.get(t.questions, { q }));
	const writeQ = (row: KnownQuestion, patch?: Partial<KnownQuestion>) => {
		if (patch === undefined) tx.put(t.questions, row);
		else tx.update(t.questions, { q: row.q }, patch);
		written.set(row.q, patch === undefined ? row : { ...row, ...patch });
	};
	const cutoff = Math.max(0, now - ENDED_KEEP_MS) as EpochMs;
	const applyGone = async (e: SyncEndedInput, clearShown: boolean) => {
		const existing = await getQ(e.q);
		const gone = { how: "gone" as const, by: "" as const, answer: [] as Words[], at: e.at };
		if (existing !== undefined) {
			if (existing.ended === null)
				writeQ(existing, { ...(clearShown ? { shown: false } : {}), ended: gone, endedAt: e.at });
		} else if (e.at > cutoff) writeQ(makeQuestion(e.q, e.source, now, { ended: gone, endedAt: e.at }));
	};

	const goneByQ = new Map<string, SyncEndedInput>();
	for (const e of ended) {
		if (e.how === "gone") goneByQ.set(e.q, e);
		else {
			const updated = recordAnswered(tx, t.questions, await getQ(e.q), { ...e, now, cutoff });
			if (updated !== undefined) written.set(updated.q, updated);
		}
	}
	if (!live) {
		for (const e of goneByQ.values()) await applyGone(e, true);
		return { visible: [], ended: [], presses: [] };
	}

	const candidates = new Map<string, { readonly item: SyncOpenInput; readonly existing?: KnownQuestion }>();
	for (const item of open) {
		if (candidates.has(item.q)) continue;
		const existing = await getQ(item.q);
		// Rule 4: `answered` is final, and only a real request (`item.real`) may clear `gone`.
		if (existing?.ended?.how === "answered" || (existing?.ended?.how === "gone" && !item.real)) {
			if (existing.shown) writeQ(existing, { shown: false });
			continue;
		}
		if (existing !== undefined && existing.source !== "" && existing.source !== item.source) continue;
		candidates.set(item.q, { item, existing });
	}

	const visible = new Map<string, { readonly item: SyncOpenInput; readonly existing?: KnownQuestion }>();
	for (const row of await collect(tx.rows(t.questions, byShownQuery))) {
		const cur = written.get(row.q) ?? row;
		if (!cur.shown) continue;
		const cand = candidates.get(cur.q);
		if (cand !== undefined) visible.set(cur.q, cand);
		else if (cur.ended === null) {
			const srcGone = goneByQ.get(cur.q);
			const goneAt = srcGone !== undefined && srcGone.at > cutoff ? srcGone.at : now;
			writeQ(cur, {
				shown: false,
				ended: { how: "gone", by: "", answer: [], at: goneAt },
				endedAt: goneAt,
				seenAt: now,
			});
		} else writeQ(cur, { shown: false, seenAt: now });
	}
	for (const cand of [...candidates.values()]
		.filter((c) => !visible.has(c.item.q))
		.sort((a, b) => byTimeQ(a.item, b.item))) {
		if (visible.size >= QUESTIONS_MAX) break;
		visible.set(cand.item.q, cand);
	}
	for (const { item, existing } of visible.values()) {
		const parts = item.parts.length > 0 ? item.parts : (existing?.parts ?? []);
		const fresh =
			existing?.shown === true &&
			existing.wasShown &&
			existing.ended === null &&
			existing.source === item.source &&
			existing.address === item.address &&
			sameJson(existing.lookup, item.lookup) &&
			sameSourceParts(existing.parts, parts) &&
			now - existing.seenAt < refreshMs;
		if (!fresh)
			writeQ(
				makeQuestion(item.q, item.source, now, {
					address: item.address,
					lookup: item.lookup,
					parts,
					shown: true,
					wasShown: true,
					unsure: existing?.unsure === true,
				}),
			);
	}
	for (const { item, existing } of candidates.values()) {
		if (
			!visible.has(item.q) &&
			existing !== undefined &&
			((existing.ended?.how === "gone" && item.real) || now - existing.seenAt >= refreshMs)
		)
			writeQ(existing, { ended: null, endedAt: ZERO_MS, seenAt: now });
	}
	for (const e of goneByQ.values()) if (!candidates.has(e.q)) await applyGone(e, false);

	const openPresses = await collect(tx.rows(t.presses, byOpenQuery));
	const recentFinals = await collect(tx.rows(t.presses, recentFinalQuery((now - PRESS_FINAL_SHOW_MS) as EpochMs)));
	const busyQs = new Set(openPresses.map((p) => p.q));
	const endedRows = new Map<string, KnownQuestion>();
	for (const row of await collect(tx.rows(t.questions, recentEndedQuery(cutoff)))) endedRows.set(row.q, row);
	for (const [q, row] of written)
		if (row.ended !== null && row.endedAt > cutoff) endedRows.set(q, row);
		else endedRows.delete(q);
	const shownEnded: Ended[] = [];
	const otherEnded: Ended[] = [];
	for (const row of endedRows.values())
		if (!visible.has(row.q) && row.ended !== null)
			(row.wasShown ? shownEnded : otherEnded).push({ q: row.q, ...row.ended });
	shownEnded.sort(byTimeQ);
	otherEnded.sort(byTimeQ);
	const pickedEnded = (
		shownEnded.length >= ENDED_MAX
			? shownEnded.slice(-ENDED_MAX)
			: [...otherEnded.slice(-(ENDED_MAX - shownEnded.length)), ...shownEnded]
	).sort(byTimeQ);

	return {
		visible: [...visible.values()]
			.sort((a, b) => byTimeQ(a.item, b.item))
			.map(({ item, existing }) => ({
				source: item.source,
				q: item.q,
				open: !busyQs.has(item.q),
				unsure: existing?.unsure === true,
			})),
		ended: pickedEnded.map((e) => ({ q: e.q, how: e.how, by: e.by, answer: [...e.answer], at: e.at as EpochMs })),
		presses: [...openPresses, ...recentFinals].map(pubRow),
	};
}

async function runTake(tx: Tx, t: Tables, input: Static<typeof TakeInputSchema>): Promise<TakeResult> {
	const existing = await tx.get(t.presses, { press: input.press });
	if (existing !== undefined) {
		const same =
			existing.hash === input.hash &&
			existing.pi === input.pi &&
			existing.q === input.q &&
			sameAnswers(existing.answers, input.answers);
		return same ? { kind: "existing", row: existing } : { kind: "conflict" };
	}
	const pi = await ensurePi(tx, t.meta);
	const known = await tx.get(t.questions, { q: input.q });
	const seq = Number((await tx.get(t.meta, { key: "seq" }))?.value ?? "0") + 1;
	tx.put(t.meta, { key: "seq", value: String(seq) });
	const unknownQ = input.pi === pi && (known === undefined || !known.wasShown);
	const built = unknownQ || known === undefined ? null : reconstructOriginalWords(known.parts, input.answers);
	const row: StoredPress = {
		...input,
		seq,
		rev: 1,
		source: unknownQ ? "" : (known?.source ?? ""),
		address: unknownQ ? "" : (known?.address ?? ""),
		lookup: unknownQ ? null : (known?.lookup ?? null),
		originalWords: built === null ? [] : [...built],
		step: unknownQ ? "final" : "written",
		sentWhy: "",
		open: !unknownQ,
		state: unknownQ ? "refused" : "taken",
		why: unknownQ ? "gone" : "",
		by: "",
		answer: [],
		tries: 0,
	};
	tx.put(t.presses, row);
	return { kind: "created", row };
}

async function runStep(
	tx: Tx,
	t: Tables,
	{ press, expectedRev, op }: { press: string; expectedRev: number; op: StepOp },
): Promise<StepResult> {
	const row = await tx.get(t.presses, { press });
	if (row === undefined || row.rev !== expectedRev) return { kind: "stale", row: row ?? null };
	const known = op.kind === "sent" || op.kind === "final" ? await tx.get(t.questions, { q: row.q }) : undefined;
	const rev = row.rev + 1;
	let patch: Partial<StoredPress>;

	if (op.kind === "sent") {
		if (known?.ended?.how === "answered") return { kind: "stale", row };
		const originalWords = row.originalWords.length > 0 ? row.originalWords : (op.originalWords ?? []);
		if (originalWords.length === 0) return { kind: "stale", row };
		patch = {
			step: "sent",
			sentWhy: "",
			address: op.address || row.address,
			lookup: op.lookup ?? row.lookup,
			originalWords: [...originalWords],
			rev,
		};
	} else if (op.kind === "final") {
		if (known?.ended?.how === "answered" && !(op.state === "refused" && op.why === "other_pi")) {
			const originalWords =
				row.originalWords.length > 0
					? row.originalWords
					: known.parts.length > 0
						? (reconstructOriginalWords(known.parts, row.answers) ?? [])
						: [];
			const want = settleConfirmed({ ...row, originalWords }, known.ended);
			const ok =
				op.state === want.state &&
				op.why === want.why &&
				(want.state === "arrived" || want.state === "already"
					? (want.answer.length === 0
							? op.answer.length === 0
							: compareWords(want.answer, op.answer) === "same") && mergeBy(want.by, op.by) === op.by
					: op.answer.length === 0 && op.by === "");
			if (!ok) return { kind: "stale", row };
		}
		patch = {
			step: "final",
			open: false,
			state: op.state,
			why: op.why,
			by: op.by,
			answer: op.answer,
			at: op.at,
			rev,
		};
		if (op.state === "unsure") {
			if (known !== undefined && known.ended?.how !== "answered" && !known.unsure)
				tx.update(t.questions, { q: row.q }, { unsure: true });
		} else if (op.state === "arrived" || op.state === "already") {
			recordAnswered(tx, t.questions, known, {
				q: row.q,
				source: row.source,
				answer: op.answer,
				by: op.by,
				at: op.at,
				now: op.at,
				cutoff: ZERO_MS,
			});
		}
	} else {
		patch =
			op.kind === "written_wait"
				? {
						step: "written",
						sentWhy: "",
						why: "waits",
						waitSince: row.waitSince ?? op.at,
						tries: row.tries + 1,
						retryAt: op.retryAt,
						at: row.why === "waits" ? row.at : op.at,
						rev,
					}
				: { sentWhy: op.sentWhy, rev };
	}
	tx.update(t.presses, { press }, patch);
	return { kind: "ok", row: { ...row, ...patch } };
}

async function collect<T>(iter: AsyncIterable<T>): Promise<T[]> {
	const out: T[] = [];
	for await (const row of iter) out.push(row);
	return out;
}
