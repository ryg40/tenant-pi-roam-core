// Pure translation, deliverable checks, proofs, and Rule 4 question state machine between `hc-chat` and `phone-desk`.

import { createHash } from "node:crypto";
import type { JsonValue } from "@earendil-works/pi-roam/v1";
import type {
	HcAgent,
	HcChatHead,
	HcChatOutcome,
	HcChatQuestion,
	HcChatRequest,
	HcChatRequestAnswer,
	HcChatRow,
} from "./joints.ts";
import { isChoiceRisky } from "./risk.ts";
import type { Looked, Sent } from "./source.ts";
import { type Answer, checkAnswers, type Ended, type PressBy, type SourceQuestion, type Words } from "./wire.ts";

/** Maximum UTF-8 byte length accepted by `hc-chat/commands.ts` (`RESPOND_MAX`). */
export const COMMAND_BYTES_MAX = 16_384;
/** Time a question stays `between` after a good read first shows its request absent (desk-design/receipts.md rule 4). */
export const BETWEEN_MS = 10_000;

const RECOMMENDED_RE = /^\s*\(recommended\)\s+|\s+\(recommended\)\s*$/i;
// Control characters refused by `hc-chat/engine/questions.mjs` (`BAD_TEXT`): all but tab and newline, plus lone surrogates.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matches hc-chat's text boundary check
const BAD_CHAT_TEXT = /[\x00-\x08\x0b-\x1f\x7f-\x9f\ud800-\udfff]/u;
const BAD_ANSWER = { kind: "refused", why: "bad_answer" } as const;
const WAITS = { kind: "not_now", why: "waits" } as const;
const NOT_LIVE = { kind: "not_now", why: "not_live" } as const;
const TERMINAL = { kind: "refused", why: "terminal" } as const;
const FALLBACK_NOTE = {
	permission: "Permission needed in terminal",
	auth: "Login needed in terminal",
	question: "Question waiting in terminal",
} as const;
const TRANSIENT_PROBLEMS = new Set(["no_hc", "no_core", "busy", "hc_failed", "hc_timeout", "read_failed", "silent"]);
// Pre-stdin refusals from `hc-chat/commands.ts`; `bridge` stays unknown because `spool.py` `not_applied` can follow a write.
const REFUSED_MAP: Readonly<Record<Extract<HcChatOutcome, { result: "refused" }>["why"], Sent>> = {
	waits: WAITS,
	not_live: NOT_LIVE,
	gone: WAITS,
	too_long: BAD_ANSWER,
	guessed: TERMINAL,
	read_only: TERMINAL,
	other_session: { kind: "refused", why: "not_taken" },
	other_turn: { kind: "refused", why: "not_taken" },
	bridge: { kind: "unknown" },
};

/** Persisted question identity stored in SQLite `lookup` to verify receipts across restarts. */
export type DialogLookup = {
	readonly terminal: string;
	readonly session: string;
	readonly item: string;
	readonly digest: string;
	readonly kind: HcChatRequest["kind"];
	readonly partsDigest: string;
};
/** Question identity passed to `stepQuestion`. */
export type QuestionRef = { readonly q: string; readonly address: string; readonly lookup: DialogLookup };
/** Tagged lifecycle state of one question (desk-design/receipts.md rule 4). */
export type QuestionState =
	| { readonly kind: "open" | "standin" | "unknown" }
	| { readonly kind: "between"; readonly since: number }
	| { readonly kind: "ended"; readonly ended: Ended };

/**
 * Whether `req` only repeats a question of the chat (`call_...`) that nothing here can answer. One that `hc-chat` answers
 * by keys, after a check of the screen, has such an id too, but takes `accept`.
 */
export const isStandIn = (req: Pick<HcChatRequest, "id" | "decisions">): boolean =>
	req.id.startsWith("call_") && !req.decisions.includes("accept");

const sha256Hex = (v: unknown, len: number): string =>
	createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, len);
const reqVer = (h: Pick<HcChatHead, "terminal" | "session" | "guessed">, r: HcChatRequest): string =>
	`${h.terminal}|${h.session}|${h.guessed ? 1 : 0}|${r.id}|${r.rev}|${r.digest}|${r.freeText ? 1 : 0}|${r.decisions.join(",")}`;

/** Computes contract section 4 question name `q` from address, terminal start, session, item, digest (and id for permissions). */
export const dialogQuestionId = (
	address: string,
	terminal: string,
	session: string,
	req: Pick<HcChatRequest, "kind" | "item" | "digest" | "id">,
): string =>
	`q_${sha256Hex(req.kind === "permission" ? [address, terminal, session, req.item, req.digest, req.id] : [address, terminal, session, req.item, req.digest], 24)}`;

/** Computes a canonical digest of trimmed question parts and choices, stable between `request.open` and `question.open`. */
export const questionPartsDigest = (qs: readonly HcChatQuestion[]): string =>
	sha256Hex(
		qs.map((p) => [
			p.header.trim(),
			p.text.trim(),
			p.multi,
			p.options.map((o) => [o.label.trim(), o.description.trim()]),
		]),
		32,
	);

/** Finds the question row for `item` in `rows`. */
export const findQuestionRow = (rows: readonly HcChatRow[], item: string): HcChatRow | undefined =>
	item === ""
		? undefined
		: rows.find(
				(r) => r.item.kind === "question" && r.key.includes("|") && r.key.slice(r.key.indexOf("|") + 1) === item,
			);

/** Strips `(Recommended)` from a choice label while keeping the original text for engine delivery. */
export const stripRecommended = (original: string): { readonly label: string; readonly recommended: boolean } =>
	RECOMMENDED_RE.test(original)
		? { label: original.replace(RECOMMENDED_RE, "").trim() || original, recommended: true }
		: { label: original, recommended: false };

/** Rule 1 Proof 2 (Claude Code only): complete original words from an uncut answered row, apart from notes. */
export function chatProof(head: HcChatHead, row: HcChatRow): readonly Words[] | undefined {
	if (!/^(?:claude|claude-code)$/i.test(head.program) || row.cut) return undefined;
	if (row.item.kind !== "question" || row.item.state !== "answered") return undefined;
	const qs = row.item.questions;
	if (qs.length === 0 || qs.some((p) => p.original === undefined || p.original.trim() === "")) return undefined;
	return qs.map((p, i) => ({ part: String(i), words: p.original! }));
}

/** Maps a `hc-chat` `Outcome` to `Sent` for refusals, unconfirmed results, or keys-accepted outcomes. */
export function mapHcChatOutcome(
	outcome: HcChatOutcome,
	proved: { readonly answer: readonly Words[]; readonly by: PressBy } | undefined,
): Sent {
	if (outcome.result === "refused") return REFUSED_MAP[outcome.why];
	if (outcome.result !== "accepted" || proved === undefined) return { kind: "unknown" };
	return { kind: "taken", answer: proved.answer, by: proved.by };
}

/** Single pure function for rule 4 of `desk-design/receipts.md`: first matching line wins. */
export function stepQuestion(
	prev: QuestionState | undefined,
	{ q, address, lookup }: QuestionRef,
	head: HcChatHead | undefined,
	rows: readonly HcChatRow[],
	now: number,
): QuestionState {
	if (prev?.kind === "ended" && prev.ended.how === "answered") return prev;
	// 1. No good read now -> state stays as before (shown as `terminal`; never ends by this).
	if (head === undefined || isReadFailureHead(head)) return prev ?? { kind: "unknown" };
	const same =
		lookup.terminal !== "" &&
		lookup.session !== "" &&
		head.terminal === lookup.terminal &&
		head.session === lookup.session;
	const mine =
		head.link === "live" && same
			? head.requests.find((r) => dialogQuestionId(address, head.terminal, head.session, r) === q)
			: undefined;
	// 2. Our real request is there -> open (reopens an `ended gone` question too).
	if (mine !== undefined && !isStandIn(mine)) return { kind: "open" };
	const gone = (at: number): QuestionState =>
		prev?.kind === "ended" ? prev : { kind: "ended", ended: { q, how: "gone", by: "", answer: [], at } };
	const item = same && lookup.kind === "question" && lookup.digest !== "" ? lookup.item : "";
	const row = findQuestionRow(rows, item);
	const qRow = row?.item.kind === "question" ? row.item : undefined;
	const sameParts =
		qRow !== undefined && lookup.partsDigest !== "" && questionPartsDigest(qRow.questions) === lookup.partsDigest;
	// 3. There is a proof (Claude Code original words) -> ended `answered` (replaces `ended gone` too).
	const proof = same && sameParts && row !== undefined ? chatProof(head, row) : undefined;
	if (proof !== undefined)
		return { kind: "ended", ended: { q, how: "answered", by: "", answer: proof, at: row!.at ?? now } };
	// Ended stays ended for every later look; a stand-in opens nothing that has ended.
	if (prev?.kind === "ended") return prev;
	// 4. Another request is under the item, or the row is answered without proof, or cancelled -> ended `gone`.
	if (item !== "" && head.requests.some((r) => r.item === item && r.digest !== lookup.digest)) return gone(now);
	if (sameParts && (qRow.state === "answered" || qRow.state === "cancelled")) return gone(row!.at ?? now);
	if (prev === undefined) {
		if (mine !== undefined) return { kind: "standin" };
		if (!same || head.link === "refused" || (qRow !== undefined && !sameParts)) return { kind: "unknown" };
		if (head.link === "live" && sameParts && qRow.state === "open") return { kind: "between", since: now };
		return qRow === undefined && head.earlierTurns > 0 ? { kind: "unknown" } : gone(now);
	}
	if (prev.kind === "standin") return mine !== undefined ? prev : gone(now);
	// 5. The request is not there, less than 10 s since a good read first said so -> between (with this time).
	if (head.link === "live" && same) {
		const since = prev.kind === "between" ? prev.since : now;
		if (now - since < BETWEEN_MS) return { kind: "between", since };
	}
	// 6. After 10 s: a still-live stand-in stays `standin` (`terminal`); else ended `gone`.
	return mine !== undefined ? { kind: "standin" } : gone(now);
}

/** Projects a `QuestionState` into a `Source.look` result. */
export const lookedOfState = (q: string, s: QuestionState): Looked => {
	if (s.kind === "ended")
		return s.ended.how === "answered"
			? { kind: "answered", answer: s.ended.answer, by: s.ended.by }
			: { kind: "gone" };
	return s.kind === "unknown" ? { kind: "unknown" } : { kind: "open", q };
};

/** Shared live check used fresh by both `prepare` and `send` to validate state, version, choices, own-text gate, and size. */
export function checkDeliverableRequest(
	head: HcChatHead | undefined,
	question: SourceQuestion,
	answers: readonly Answer[],
	version: string,
) {
	if (head === undefined || head.link !== "live") return NOT_LIVE;
	if (head.commandWaits) return WAITS;
	if (head.guessed) return TERMINAL;
	const req = head.requests.find(
		(r) => dialogQuestionId(question.address, head.terminal, head.session, r) === question.q,
	);
	if (req === undefined) return WAITS;
	if (req.kind !== "question" || !hasChoices(req) || !req.decisions.includes("accept")) return TERMINAL;
	if (reqVer(head, req) !== version) return WAITS;
	if (question.parts.length !== req.questions.length || checkAnswers(question, answers) !== undefined)
		return BAD_ANSWER;

	const ownOk = req.freeText && req.id.startsWith("req_");
	const byPart = new Map(answers.map((a) => [a.part, a]));
	const built: HcChatRequestAnswer["answers"] = [];
	for (let i = 0; i < question.parts.length; i++) {
		const spec = question.parts[i]!;
		const { choices, own } = byPart.get(spec.part)!;
		if (own !== null && (!ownOk || BAD_CHAT_TEXT.test(own))) return BAD_ANSWER;
		const picked = new Set(choices);
		built.push({
			question: i,
			selected: spec.choices.filter((c) => picked.has(c.id)).map((c) => c.original),
			text: own,
		});
	}
	const wire = {
		id: "c1",
		type: "request.respond",
		request_id: req.id,
		digest: req.digest,
		session: head.session,
		decision: "accept",
		answers: built.map((a) => ({ question_index: a.question, selected: a.selected, custom_text: a.text })),
	};
	return Buffer.byteLength(JSON.stringify(wire)) > COMMAND_BYTES_MAX
		? BAD_ANSWER
		: {
				kind: "ok" as const,
				payload: { session: head.session, request: req.id, rev: req.rev, decision: "accept", answers: built },
			};
}

/** Builds a persisted `DialogLookup` from a live `head` and `req`. */
export const lookupOfRequest = (head: Pick<HcChatHead, "terminal" | "session">, req: HcChatRequest): DialogLookup => ({
	terminal: head.terminal,
	session: head.session,
	item: req.item,
	digest: req.digest,
	kind: req.kind,
	partsDigest: req.kind === "question" && hasChoices(req) ? questionPartsDigest(req.questions) : "",
});

/** Translates one `hc-chat` request into a `SourceQuestion` for the phone desk. */
export function buildQuestionObject(
	address: string,
	q: string,
	head: HcChatHead,
	req: HcChatRequest,
	agent: HcAgent | undefined,
	at: number,
): SourceQuestion {
	const withChoices = req.kind === "question" && hasChoices(req);
	const own = req.freeText && req.id.startsWith("req_");
	const answerable = withChoices && !head.guessed && req.decisions.includes("accept");
	return {
		q,
		kind: answerable ? "dialog" : "terminal",
		address,
		from: agent?.title || agent?.program || head.program || address,
		space: agent?.space ?? "",
		at,
		quiet: agent?.quiet ?? true,
		open: true,
		note: answerable ? "" : req.summary || FALLBACK_NOTE[req.kind],
		version: reqVer(head, req),
		lookup: lookupOfRequest(head, req),
		real: !isStandIn(req),
		parts: withChoices
			? req.questions.map((p, i) => ({
					part: String(i),
					header: p.header,
					text: p.text,
					many: p.multi,
					own,
					need: true,
					picked: null,
					choices: p.options.map((o, j) => {
						const { label, recommended } = stripRecommended(o.label);
						return {
							id: String(j),
							label,
							original: o.label,
							text: o.description,
							recommended,
							risk: isChoiceRisky(label, o.description),
						};
					}),
				}))
			: [],
	};
}

/** Parses persisted SQLite `lookup` JSON at the storage trust boundary. */
export function parseLookup(raw: JsonValue): DialogLookup | undefined {
	// Trust boundary: JSON loaded from SQLite `questions.lookup` / `presses.lookup`.
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const { terminal, session, item, digest, kind, partsDigest } = raw;
	if (
		typeof terminal !== "string" ||
		typeof session !== "string" ||
		typeof item !== "string" ||
		typeof digest !== "string"
	)
		return undefined;
	if (kind !== "question" && kind !== "permission" && kind !== "auth") return undefined;
	return { terminal, session, item, digest, kind, partsDigest: typeof partsDigest === "string" ? partsDigest : "" };
}

/** Whether `req` carries at least one question part and every part has at least one option. */
export const hasChoices = (req: HcChatRequest): boolean =>
	req.questions.length > 0 && req.questions.every((part) => part.options.length > 0);

/** Whether `head` represents an unread or dropped bridge stream rather than a valid snapshot. */
export const isReadFailureHead = (head: HcChatHead): boolean =>
	head.link === "connecting" ||
	head.link === "lost" ||
	(head.link === "refused" && TRANSIENT_PROBLEMS.has(head.problem?.code ?? ""));
