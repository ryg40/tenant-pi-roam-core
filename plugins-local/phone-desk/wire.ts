// Wire types, limits, trust-boundary press parsing, answer validation, original-word matching, and field comparisons for contract v1.

import { createHash } from "node:crypto";
import { arr, bool, type JsonValue, nullable, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";

export const WIRE_VERSION = 1 as const;
export const DESK_INFO_KIND = "pi-roam-phone-desk" as const;
export const HOLD_MAX_SECONDS = 600;
export const HOLDS_PER_SIGN_IN = 4;
export const QUESTIONS_MAX = 50;
export const PARTS_MAX = 30;
export const ENDED_MAX = 50;
export const ENDED_KEEP_MS = 60 * 60 * 1000;
export const PRESS_FINAL_SHOW_MS = 10 * 60 * 1000;
export const PRESS_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
export const AGENTS_MAX = 200;
export const PRESS_BODY_MAX = 256 * 1024;
export const OWN_MAX = 1000;
/** The pages of a chat and of a terminal: paths on this Pi, for the address of a question or an agent. */
export const PAGES = {
	chat: "/-/{address}?app=tenant.hc-chat.chat",
	terminal: "/-/{address}?app=tenant.hc-terminal.terminal",
} as const;
export const UNSURE_NOTE = "An earlier answer was not confirmed. Look at the terminal.";

const IDENT_MAX = 100;
const CHOICES_PER_ANSWER_MAX = 100;
const PRESS_NAME_RE = /^p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const AnswerSchema = obj({ part: str(), choices: arr(str()), own: nullable(str()) });
export const WordsSchema = obj({ part: str(), words: str() });
export const SourceChoiceSchema = obj({
	id: str(),
	label: str(),
	original: str(),
	text: str(),
	recommended: bool(),
	risk: bool(),
});
export const PickedSchema = obj({ choices: arr(str()), own: nullable(str()) });
export const SourcePartSchema = obj({
	part: str(),
	header: str(),
	text: str(),
	many: bool(),
	own: bool(),
	need: bool(),
	picked: nullable(PickedSchema),
	choices: arr(SourceChoiceSchema),
});
export const PressStateSchema = oneOf("taken", "arrived", "already", "refused", "unsure");
export const FinalPressStateSchema = oneOf("arrived", "already", "refused", "unsure");
export const PressBySchema = oneOf("", "phone", "desk");

export type Answer = Static<typeof AnswerSchema>;
export type Words = Static<typeof WordsSchema>;
export type SourceChoice = Static<typeof SourceChoiceSchema>;
export type Choice = Omit<SourceChoice, "original">;
export type Picked = Static<typeof PickedSchema>;
export type SourcePart = Static<typeof SourcePartSchema>;
export type Part = Omit<SourcePart, "choices"> & { readonly choices: readonly Choice[] };
export type QuestionKind = "dialog" | "report" | "terminal";
export type PressState = Static<typeof PressStateSchema>;
export type FinalPressState = Static<typeof FinalPressStateSchema>;
export type PressBy = Static<typeof PressBySchema>;
export type RefusedWhy = "changed" | "bad_answer" | "terminal" | "not_taken";
export type Why = RefusedWhy | "gone" | "name_used" | "other_pi";
export type DeskState = "live" | "starting" | "no_hc";
export type WordsMatch = "same" | "other" | "unclear";

export type WireQuestion = {
	readonly q: string;
	readonly kind: QuestionKind;
	readonly address: string;
	readonly from: string;
	readonly space: string;
	readonly at: number;
	readonly quiet: boolean;
	readonly open: boolean;
	readonly note: string;
	readonly parts: readonly Part[];
};
export type SourceQuestion = Omit<WireQuestion, "parts"> & {
	readonly version: string;
	readonly lookup: JsonValue;
	readonly waits?: boolean;
	readonly real?: boolean;
	readonly parts: readonly SourcePart[];
};
export type Ended = {
	readonly q: string;
	readonly how: "answered" | "gone";
	readonly by: PressBy;
	readonly answer: readonly Words[];
	readonly at: number;
};
export type AgentRow = {
	readonly address: string;
	readonly name: string;
	/** The name of the space when `spaceId` is there, else the label from `hc-agents` as it came (`<space> / <tab>`). */
	readonly space: string;
	/** The space id from `hc-window`, omitted when unavailable or for a loose terminal. */
	readonly spaceId?: string;
	readonly group: "needs-you" | "done" | "working" | "idle";
	readonly since: number;
	/** The machine of the agent (local or remote), or `""`. */
	readonly machine: string;
	/** It is Commandr, the coordinator that directs all others. */
	readonly commandr: boolean;
	/** The role from hc (`skill.role`), omitted when empty. */
	readonly role?: string;
	/** True for the space's active coordinator (newest live coordinator running an agent), omitted otherwise. */
	readonly lead?: boolean;
};
export type PressWord = {
	readonly v: typeof WIRE_VERSION;
	readonly press: string;
	readonly q: string;
	readonly state: PressState;
	readonly why: string;
	readonly by: PressBy;
	readonly answer: readonly Words[];
	readonly at: number;
};
export type DeskWord = {
	readonly v: typeof WIRE_VERSION;
	readonly pi: string;
	readonly cursor: string;
	readonly at: number;
	readonly state: DeskState;
	readonly questions: readonly WireQuestion[];
	readonly ended: readonly Ended[];
	readonly presses: readonly PressWord[];
	readonly agents: readonly AgentRow[];
	/** How many agents run. It is more than `agents` holds when the desk left some out. */
	readonly agentsTotal: number;
	readonly pages: typeof PAGES;
};
export type DeskInfoWord = {
	readonly desk: typeof DESK_INFO_KIND;
	readonly v: typeof WIRE_VERSION;
};
export type BadPressWord = { readonly v: typeof WIRE_VERSION; readonly error: "bad_press" };
export type PressBody = {
	readonly v: typeof WIRE_VERSION;
	readonly pi: string;
	readonly press: string;
	readonly q: string;
	readonly at: number;
	readonly answers: readonly Answer[];
};

/** Parses and validates a wire `POST /press` body; returns `undefined` if it does not match section 3. */
export function parsePress(raw: unknown): PressBody | undefined {
	// Trust boundary: wire JSON from an HTTP request.
	if (!isRecord(raw) || raw.v !== WIRE_VERSION) return undefined;
	const { pi, press, q, at, answers } = raw;
	if (!isIdent(pi) || !isIdent(q) || typeof press !== "string" || !PRESS_NAME_RE.test(press)) return undefined;
	if (typeof at !== "number" || !Number.isFinite(at) || !Array.isArray(answers) || answers.length > PARTS_MAX)
		return undefined;
	const parsed: Answer[] = [];
	for (const entry of answers) {
		if (!isRecord(entry)) return undefined;
		const { part, choices, own } = entry;
		if (
			!isIdent(part) ||
			!Array.isArray(choices) ||
			choices.length > CHOICES_PER_ANSWER_MAX ||
			(own !== null && typeof own !== "string") ||
			!choices.every(isIdent)
		)
			return undefined;
		parsed.push({ part, choices: [...choices], own });
	}
	return { v: WIRE_VERSION, pi, press, q, at, answers: parsed };
}

/** Clamps the `hold` query parameter (seconds) into `[0, 600]`. */
export function parseHoldSeconds(raw: string | null): number {
	// Trust boundary: wire query string.
	const v = raw === null || raw === "" ? 0 : Number(raw);
	return !Number.isFinite(v) || v <= 0 ? 0 : Math.min(v, HOLD_MAX_SECONDS);
}

/** Checks whether `answers` fit `question` for delivery; returns `"terminal"` or `"bad_answer"` on mismatch. */
export const checkAnswers = (
	question: Pick<WireQuestion, "kind" | "parts">,
	answers: readonly Answer[],
): "terminal" | "bad_answer" | undefined =>
	question.kind === "terminal" ? "terminal" : validateParts(question.parts, answers, true);

/** Reconstructs original choice words in part and choice order, allowing `own` even if `part.own` later flipped false. */
export function reconstructOriginalWords(
	parts: readonly SourcePart[],
	answers: readonly Answer[],
): readonly Words[] | null {
	if (validateParts(parts, answers, false) !== undefined) return null;
	const words = originalWordsOf(parts, answers);
	return words.length > 0 ? words : null;
}

/** Formats `answers` using each choice's original words (`choice.original`) in the order of parts and choices. */
export function originalWordsOf(parts: readonly SourcePart[], answers: readonly Answer[]): readonly Words[] {
	const byPart = new Map(answers.map((a) => [a.part, a]));
	const out: Words[] = [];
	for (const spec of parts) {
		const a = byPart.get(spec.part);
		if (a === undefined) continue;
		const picked = new Set(a.choices);
		const labels = spec.choices.filter((c) => picked.has(c.id)).map((c) => c.original);
		if (a.own !== null) labels.push(a.own);
		out.push({ part: spec.part, words: labels.join(", ") });
	}
	return out;
}

/** Computes a deterministic SHA-256 hex digest over `(pi, q, answers)`. */
export function contentHash(pi: string, q: string, answers: readonly Answer[]): string {
	const hash = createHash("sha256");
	const add = (t: string): void => void hash.update(`${t.length}:${t};`);
	add(pi);
	add(q);
	add(String(answers.length));
	for (const a of answers) {
		add(a.part);
		add(String(a.choices.length));
		for (const c of a.choices) add(c);
		if (a.own === null) hash.update("N;");
		else hash.update(`S${a.own.length}:${a.own};`);
	}
	return hash.digest("hex");
}

/** Compares two answer lists field by field. */
export const sameAnswers = (a: readonly Answer[], b: readonly Answer[]): boolean =>
	sameList(a, b, (l, r) => l.part === r.part && l.own === r.own && sameList(l.choices, r.choices, eqStr));

/** Compares sent words with original proof words part by part per desk-design/receipts.md rule 2. */
export function compareWords(sent: readonly Words[], actual: readonly Words[]): WordsMatch {
	if (sent.length === 0 || sent.length !== actual.length) return "other";
	const byPart = new Map<string, string>();
	for (const e of actual) {
		if (byPart.has(e.part)) return "other";
		byPart.set(e.part, e.words);
	}
	let allSame = true;
	const seen = new Set<string>();
	for (const e of sent) {
		const got = seen.has(e.part) ? undefined : byPart.get(e.part);
		if (got === undefined) return "other";
		seen.add(e.part);
		if (e.words.trim() === got.trim()) continue;
		const a = loosePieces(e.words);
		const b = loosePieces(got);
		if (a.size !== b.size || [...a].some((x) => !b.has(x))) return "other";
		allSame = false;
	}
	return allSame ? "same" : "unclear";
}

/** Compares two word lists field by field in order without normalization. */
export const sameExactWords = (a: readonly Words[], b: readonly Words[]): boolean =>
	sameList(a, b, (x, y) => x.part === y.part && x.words === y.words);

const loosePieces = (t: string): Set<string> =>
	new Set(
		t
			.split(",")
			.map((s) => s.trim().replace(/\s+/g, " "))
			.filter(Boolean),
	);

/** Compares two `SourcePart` lists field by field, including original choice words. */
export const sameSourceParts = (a: readonly SourcePart[], b: readonly SourcePart[]): boolean =>
	samePartList(a, b, (x, y) => sameChoice(x, y) && x.original === y.original);

/** Compares two `WireQuestion` lists field by field. */
export const sameWireQuestions = (a: readonly WireQuestion[], b: readonly WireQuestion[]): boolean =>
	sameList(a, b, (l, r) => sameQ(l, r) && samePartList(l.parts, r.parts, sameChoice));

/** Compares two `SourceQuestion` lists field by field without serialization. */
export const sameSourceQuestions = (a: readonly SourceQuestion[], b: readonly SourceQuestion[]): boolean =>
	sameList(
		a,
		b,
		(l, r) =>
			sameQ(l, r) &&
			l.version === r.version &&
			l.waits === r.waits &&
			l.real === r.real &&
			sameJson(l.lookup, r.lookup) &&
			sameSourceParts(l.parts, r.parts),
	);

/** Compares two `Ended` lists field by field. */
export const sameEndedList = (a: readonly Ended[], b: readonly Ended[]): boolean =>
	sameList(
		a,
		b,
		(l, r) => l.q === r.q && l.how === r.how && l.by === r.by && l.at === r.at && sameExactWords(l.answer, r.answer),
	);

/** Compares two `AgentRow` lists field by field. */
export const sameAgentRows = (a: readonly AgentRow[], b: readonly AgentRow[]): boolean =>
	sameList(
		a,
		b,
		(l, r) =>
			l.address === r.address &&
			l.name === r.name &&
			l.space === r.space &&
			(l.spaceId ?? "") === (r.spaceId ?? "") &&
			l.group === r.group &&
			l.since === r.since &&
			l.machine === r.machine &&
			l.commandr === r.commandr &&
			(l.role ?? "") === (r.role ?? "") &&
			(l.lead === true) === (r.lead === true),
	);

/** Compares two strict JSON values structurally without serialization. */
export function sameJson(a: JsonValue, b: JsonValue): boolean {
	if (a === b) return true;
	if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
	if (Array.isArray(a)) return Array.isArray(b) && sameList(a, b, sameJson);
	if (Array.isArray(b)) return false;
	const aKeys = Object.keys(a);
	return aKeys.length === Object.keys(b).length && aKeys.every((k) => Object.hasOwn(b, k) && sameJson(a[k]!, b[k]!));
}

/** Whether `state` is final (never changes again). */
export const isFinalState = (state: PressState): boolean => state !== "taken";

/** Strips source-only fields (`version`, `lookup`, `choice.original`), stamps `open`, and forces `terminal` when `unsure`. */
export const toWireQuestion = (q: SourceQuestion, open: boolean, unsure = false): WireQuestion => ({
	q: q.q,
	kind: unsure ? "terminal" : q.kind,
	address: q.address,
	from: q.from,
	space: q.space,
	at: q.at,
	quiet: q.quiet,
	open,
	note: unsure ? UNSURE_NOTE : q.note,
	parts: q.parts.map((p) => ({
		...p,
		choices: p.choices.map(({ id, label, text, recommended, risk }) => ({ id, label, text, recommended, risk })),
	})),
});

/** Merges two authorship hints for the same answer words, keeping `phone` over `desk` over unknown. */
export const mergeBy = (a: PressBy, b: PressBy): PressBy =>
	a === "phone" || b === "phone" ? "phone" : a === "desk" || b === "desk" ? "desk" : "";

function validateParts(
	parts: readonly Part[],
	answers: readonly Answer[],
	enforceOwn: boolean,
): "bad_answer" | undefined {
	if (answers.length === 0) return "bad_answer";
	const seen = new Set<string>();
	for (const { part, choices, own } of answers) {
		const spec = seen.has(part) ? undefined : parts.find((one) => one.part === part);
		if (spec === undefined) return "bad_answer";
		const seenC = new Set<string>();
		for (const id of choices) {
			if (seenC.has(id) || !spec.choices.some((c) => c.id === id)) return "bad_answer";
			seenC.add(id);
		}
		if (own !== null && ((enforceOwn && !spec.own) || own.trim() === "" || own.length > OWN_MAX)) return "bad_answer";
		const count = choices.length + (own === null ? 0 : 1);
		if (spec.many ? count === 0 : count !== 1) return "bad_answer";
		seen.add(part);
	}
	return parts.some((spec) => spec.need && !seen.has(spec.part)) ? "bad_answer" : undefined;
}

const eqStr = (x: string, y: string): boolean => x === y;
const sameQ = (l: Omit<WireQuestion, "parts">, r: Omit<WireQuestion, "parts">): boolean =>
	l.q === r.q &&
	l.kind === r.kind &&
	l.address === r.address &&
	l.from === r.from &&
	l.space === r.space &&
	l.at === r.at &&
	l.quiet === r.quiet &&
	l.open === r.open &&
	l.note === r.note;
const sameChoice = (x: Choice, y: Choice): boolean =>
	x.id === y.id && x.label === y.label && x.text === y.text && x.recommended === y.recommended && x.risk === y.risk;
const samePicked = (a: Picked | null, b: Picked | null): boolean =>
	a === b || (a !== null && b !== null && a.own === b.own && sameList(a.choices, b.choices, eqStr));
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isIdent = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= IDENT_MAX;
const samePartList = <P extends Part>(
	a: readonly P[],
	b: readonly P[],
	eqC: (l: P["choices"][number], r: P["choices"][number]) => boolean,
): boolean =>
	sameList(
		a,
		b,
		(l, r) =>
			l.part === r.part &&
			l.header === r.header &&
			l.text === r.text &&
			l.many === r.many &&
			l.own === r.own &&
			l.need === r.need &&
			samePicked(l.picked, r.picked) &&
			sameList(l.choices, r.choices, eqC),
	);

function sameList<T>(a: readonly T[], b: readonly T[], eqItem: (l: T, r: T) => boolean): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (!eqItem(a[i]!, b[i]!)) return false;
	return true;
}
