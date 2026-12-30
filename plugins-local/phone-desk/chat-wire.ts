// Wire types, limits and trust-boundary parsing of the chat routes: `GET /chats`, `GET /chat` and `POST /act`.
// `docs/reference.md` has the contract in words.

import { createHash } from "node:crypto";
import { dialogQuestionId } from "./dialog-protocol.ts";
import type { HcChatHead, HcChatRow } from "./joints.ts";
import type { WIRE_VERSION } from "./wire.ts";

/** The rows of one page when the phone names no number, and the most that it can ask for. */
export const CHAT_PAGE = 60;
export const CHAT_PAGE_MAX = 300;
/** The rows of one answer take at most this many bytes, except that one row always goes. The app reads at most 2 MB. */
export const CHAT_ROWS_BYTES = 768 * 1024;
export const CHATS_MAX = 100;
/** The longest text in UTF-8 bytes: the limit of the chat engine. */
export const ACT_TEXT_BYTES = 60_000;
export const ACT_BODY_MAX = 256 * 1024;
/** New acts of one sign-in in one minute, and those that wait at one time. */
export const ACTS_PER_MINUTE = 20;
export const ACTS_OPEN_MAX = 8;
/** How long a settled act stays in the answers, and how long its ID is known. */
export const ACT_SHOW_MS = 60 * 60 * 1000;
export const ACT_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const IDENT_MAX = 200;
const ACT_NAME_RE = /^a_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ADDRESS_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)?$/;

export type ActKind = "send" | "stop";
export type ActState = "taken" | "arrived" | "refused" | "unsure";
export type ActWord = {
	readonly v: typeof WIRE_VERSION;
	readonly act: string;
	readonly kind: ActKind;
	readonly address: string;
	readonly state: ActState;
	/** Why it was refused or is not known, and what is proven of one that arrived: a word of the contract. */
	readonly why: string;
	/** The chat engine's own words, or `""`. */
	readonly reason: string;
	readonly at: number;
};
export type ActBody = {
	readonly pi: string;
	readonly act: string;
	readonly kind: ActKind;
	readonly address: string;
	readonly session: string;
	readonly text: string;
	readonly turn: number;
	/** -1: the phone did not know it. */
	readonly coreTurn: number;
};
export type BadChatWord = {
	readonly v: typeof WIRE_VERSION;
	readonly error: "bad_chat" | "bad_act" | "too_many";
};

export type ChatsState = "starting" | "live" | "lost" | "no_hc" | "no_chat";
export type ChatEntry = {
	readonly address: string;
	readonly name: string;
	readonly title: string;
	readonly space: string;
	readonly machine: string;
	readonly commandr: boolean;
	readonly state: HcChatHead["state"];
	readonly waitsFor: HcChatHead["waitsFor"];
	/** When the chat changed last, or 0. */
	readonly updatedAt: number;
};
export type ChatsWord = {
	readonly v: typeof WIRE_VERSION;
	readonly pi: string;
	readonly cursor: string;
	readonly at: number;
	readonly state: ChatsState;
	/** When the list was read from hc, or 0. */
	readonly readAt: number;
	readonly chats: readonly ChatEntry[];
	readonly acts: readonly ActWord[];
};

export type ChatHeadWord = {
	readonly link: HcChatHead["link"] | "no_chat";
	/** The code of the problem, or `""`. */
	readonly problem: string;
	readonly program: string;
	readonly model: string;
	readonly session: string;
	readonly turn: number;
	readonly coreTurn: number;
	readonly write: HcChatHead["write"];
	readonly state: HcChatHead["state"];
	readonly waitsFor: HcChatHead["waitsFor"];
	readonly note: string;
	readonly guessed: boolean;
	readonly confirmed: boolean;
	readonly earlierTurns: number;
	/** The open questions: the item in the key of the row, and the name of the same request in `desk`. */
	readonly asks: readonly { readonly item: string; readonly q: string }[];
};
export type ChatRowWord = {
	readonly key: string;
	readonly n: number;
	readonly at: number;
	readonly cut: boolean;
	readonly kind: HcChatRow["item"]["kind"];
	readonly text?: string;
	readonly from?: string;
	readonly tool?: string;
	readonly header?: string;
	readonly arg?: string;
	readonly status?: string;
	readonly size?: number;
	readonly questions?: readonly {
		readonly header: string;
		readonly text: string;
		readonly options: readonly string[];
		readonly answer: string;
	}[];
};
export type ChatWord = {
	readonly v: typeof WIRE_VERSION;
	readonly pi: string;
	readonly address: string;
	readonly cursor: string;
	readonly at: number;
	/** `reset`: the newest rows, in place of all others. `change`: rows that are new or changed. `older`: one page more. */
	readonly kind: "reset" | "change" | "older";
	/** The numbering of the rows: `n` compares only inside one. */
	readonly run: string;
	readonly head: ChatHeadWord;
	/** The newest first. */
	readonly rows: readonly ChatRowWord[];
	readonly gone: readonly string[];
	/** Of `reset` and `older`: whether the server has rows before these. */
	readonly more: boolean;
	readonly acts: readonly ActWord[];
};

export type ChatQuery = {
	readonly address: string;
	readonly since: string;
	readonly limit: number;
	/** A page of older rows: those of `run` before `n`. */
	readonly older: { readonly run: string; readonly before: number } | undefined;
};

/** Reads the query of `GET /chat` (a trust boundary); `undefined` when it names no chat. */
export function parseChatQuery(query: URLSearchParams): ChatQuery | undefined {
	const address = query.get("address") ?? "";
	if (address.length > 128 || !ADDRESS_RE.test(address)) return undefined;
	const limit = Number(query.get("limit") ?? CHAT_PAGE);
	const before = query.get("before");
	const from = before === null ? undefined : Number(before);
	if (!Number.isFinite(limit) || (from !== undefined && !Number.isSafeInteger(from))) return undefined;
	return {
		address,
		since: query.get("since") ?? "",
		limit: Math.min(CHAT_PAGE_MAX, Math.max(1, Math.floor(limit))),
		older: from === undefined ? undefined : { run: query.get("run") ?? "", before: from },
	};
}

/** Reads the body of `POST /act` (a trust boundary); `undefined` when it does not match the contract. */
export function parseAct(raw: unknown): ActBody | undefined {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
	const { v, pi, act, kind, address, session, text, turn, coreTurn } = raw as Record<string, unknown>;
	if (v !== 1 || !isIdent(pi) || !isIdent(session)) return undefined;
	if (typeof act !== "string" || !ACT_NAME_RE.test(act)) return undefined;
	if (typeof address !== "string" || address.length > 128 || !ADDRESS_RE.test(address)) return undefined;
	const base = { pi, act, address, session };
	if (kind === "send") {
		if (typeof text !== "string" || text.trim() === "" || text.includes("\0")) return undefined;
		return Buffer.byteLength(text) > ACT_TEXT_BYTES ? undefined : { ...base, kind, text, turn: -1, coreTurn: -1 };
	}
	if (kind !== "stop" || !isTurn(turn) || !isTurn(coreTurn)) return undefined;
	return { ...base, kind, text: "", turn, coreTurn };
}

/**
 * A hash of all that an act does, so that one ID never stands for two acts. Blanks around a text do not count: the chat
 * shows it without them, so two such texts cannot be told apart there.
 */
export function actHash({ pi, kind, address, session, text, turn, coreTurn }: ActBody): string {
	const hash = createHash("sha256");
	for (const part of [pi, kind, address, session, text.trim(), `${turn}`, `${coreTurn}`])
		hash.update(`${part.length}:${part};`);
	return hash.digest("hex");
}

/** The head of the chat at `address` as the phone gets it. */
export const headWordOf = (address: string, head: HcChatHead): ChatHeadWord => ({
	link: head.link,
	problem: head.problem?.code ?? "",
	program: head.program,
	model: head.model,
	session: head.session,
	turn: head.turn,
	coreTurn: head.coreTurn ?? -1,
	write: head.write,
	state: head.state,
	waitsFor: head.waitsFor,
	note: head.note,
	guessed: head.guessed,
	confirmed: head.confirmed,
	earlierTurns: head.earlierTurns,
	asks: head.requests
		.filter(({ kind, item }) => kind === "question" && item !== "")
		.map((request) => ({
			item: request.item,
			q: dialogQuestionId(address, head.terminal, head.session, request),
		})),
});

/** One row of a chat as the phone gets it: flat, with the fields of its kind only. */
export function rowWordOf({ key, n, at, cut, item }: HcChatRow): ChatRowWord {
	const base = { key, n, at: at ?? 0, cut, kind: item.kind };
	switch (item.kind) {
		case "prompt":
			return { ...base, text: item.text, from: item.from };
		case "notice":
		case "message":
			return { ...base, text: item.text };
		case "thinking":
			return { ...base, size: item.size };
		case "tool": {
			const { tool, header, arg, status, size } = item;
			return { ...base, tool, header, arg, status, size };
		}
		case "question":
			return {
				...base,
				status: item.state,
				questions: item.questions.map(({ header, text, options, answer }) => ({
					header,
					text,
					options: options.map(({ label }) => label),
					answer,
				})),
			};
	}
}

const isIdent = (value: unknown): value is string =>
	typeof value === "string" && value.length >= 1 && value.length <= IDENT_MAX;
const isTurn = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= -1;
