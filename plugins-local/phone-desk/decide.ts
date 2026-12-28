// Pure 9-line decision function from desk-design/design.md: maps a SQLite press row, synchronous facts, and `now` to one next act.

import type { StoredPress } from "./store.ts";
import {
	checkAnswers,
	compareWords,
	type DeskState,
	type FinalPressState,
	type PressBy,
	type SourceQuestion,
	type Words,
} from "./wire.ts";

export type DecideLimits = {
	readonly waitLimitMs: number;
	readonly sentSecondLookMs: number;
	readonly sentLookMaxMs: number;
};
export type ConfirmedFact = { readonly answer: readonly Words[]; readonly by: PressBy };
export type LookFact = { readonly kind: "open" | "gone" | "unknown" | "fault"; readonly startedAt: number };
export type WaitReason = "live" | "retry" | "sent_look" | "look_retry";
export type ConfirmedEnd = {
	readonly state: FinalPressState;
	readonly why: string;
	readonly by: PressBy;
	readonly answer: readonly Words[];
};

/** Plain synchronous facts about the desk and question `row.q` from `row.source`. No I/O, no clock, no store. */
export type Facts = {
	readonly pi: string;
	readonly deskState: DeskState;
	readonly open: SourceQuestion | undefined;
	readonly confirmed: ConfirmedFact | undefined;
	readonly unsure: boolean;
	readonly sentLiveSince: number | undefined;
	readonly lastLook: LookFact | undefined;
	readonly sentLookRetryAt: number | undefined;
	readonly limits: DecideLimits;
};

export type Action =
	| { readonly kind: "none" | "look" | "write_wait" }
	| { readonly kind: "send"; readonly question: SourceQuestion }
	| { readonly kind: "wait"; readonly until: number | null; readonly reason: WaitReason }
	| ({ readonly kind: "final" } & ConfirmedEnd);

const finalWord = (state: FinalPressState, why: string): Action => ({ kind: "final", state, why, by: "", answer: [] });

/** Shared Rule 2 & 3 decision for one press against a confirmed answer (used by both `decide` and `store.ts`). */
export function settleConfirmed(
	row: { readonly step: StoredPress["step"]; readonly sentWhy: string; readonly originalWords: readonly Words[] },
	confirmed: ConfirmedFact,
): ConfirmedEnd {
	const cmp = row.originalWords.length === 0 ? "other" : compareWords(row.originalWords, confirmed.answer);
	if (cmp === "unclear")
		return row.step === "sent" && row.sentWhy === ""
			? { state: "unsure", why: "", by: "", answer: [] }
			: { state: "refused", why: "gone", by: "", answer: [] };
	return { state: cmp === "same" ? "arrived" : "already", why: "", by: confirmed.by, answer: confirmed.answer };
}

/** Pure 9-line decision function from the design page: first matching line wins. */
export function decide(row: StoredPress, facts: Facts, now: number): Action {
	// 1. `final`: nothing. Another `pi`: `refused other_pi`.
	if (row.step === "final") return { kind: "none" };
	if (row.pi !== facts.pi) return finalWord("refused", "other_pi");
	// 2. Confirmed answer: compare original words per desk-design/receipts.md rules 2 and 3.
	if (facts.confirmed !== undefined) return { kind: "final", ...settleConfirmed(row, facts.confirmed) };
	// 3. `written` and the question has the mark "unsure": `refused terminal`, also when not live.
	if (row.step === "written" && facts.unsure) return finalWord("refused", "terminal");
	// 4. Not live: wait for live.
	if (facts.deskState !== "live") return { kind: "wait", until: null, reason: "live" };
	// 5. `sent`: look at 0 s and 3 s from first live moment; growing wait on look failure; 60 s hard cap.
	if (row.step === "sent") {
		const origin = facts.sentLiveSince ?? now;
		const endAt = origin + facts.limits.sentLookMaxMs;
		const secondAt = origin + facts.limits.sentSecondLookMs;
		const goodLook = facts.lastLook?.kind !== "fault" ? facts.lastLook : undefined;
		if (now >= endAt || (goodLook !== undefined && goodLook.startedAt >= secondAt))
			return row.sentWhy !== ""
				? finalWord("refused", goodLook?.kind === "gone" ? "gone" : row.sentWhy)
				: finalWord("unsure", "");
		if (facts.sentLookRetryAt !== undefined && now < facts.sentLookRetryAt)
			return { kind: "wait", until: Math.min(facts.sentLookRetryAt, endAt), reason: "look_retry" };
		if (goodLook !== undefined && goodLook.startedAt >= origin && now < secondAt)
			return { kind: "wait", until: Math.min(secondAt, endAt), reason: "sent_look" };
		return { kind: "look" };
	}
	// 6-7. `written` 15-minute expiry and backoff wait.
	const expireAt = row.waitSince === undefined ? undefined : row.waitSince + facts.limits.waitLimitMs;
	if (expireAt !== undefined && now >= expireAt)
		return finalWord("refused", facts.open !== undefined ? "not_taken" : "gone");
	if (row.retryAt !== undefined && now < row.retryAt)
		return {
			kind: "wait",
			until: expireAt === undefined ? row.retryAt : Math.min(row.retryAt, expireAt),
			reason: "retry",
		};
	// 8. `written`, not in the list of its source: one look, then the facts again.
	if (facts.open === undefined) {
		if (facts.lastLook === undefined) return { kind: "look" };
		return facts.lastLook.kind === "gone" || facts.lastLook.kind === "unknown"
			? finalWord("refused", "gone")
			: { kind: "write_wait" };
	}
	// 9. `written`, in the list: transient hold waits, else terminal first, then answers fit, else send.
	if (facts.open.waits) return { kind: "write_wait" };
	if (facts.open.kind === "terminal") return finalWord("refused", "terminal");
	if (checkAnswers(facts.open, row.answers) !== undefined) return finalWord("refused", "bad_answer");
	return { kind: "send", question: facts.open };
}
