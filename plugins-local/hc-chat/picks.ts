// What an owner picked and typed for the questions of one chat and did not send yet, and the last answer attempt for
// that chat, shared between the inbox card and the thread foot. The answers are in `chat-store.ts`, so a reload and
// another tab have the same picks, typed text and one-time-only send guards, and a replaced or gone question drops no
// typed words. The last attempt is this page's alone: after a reload, an answer that was on its way is not known.

import type { Context } from "@earendil-works/pi-roam/v1";
import { type Owned, plugin, slotOf, useAction, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useSyncExternalStore } from "react";
import {
	answerAddresses,
	answerKey,
	type ChatStore,
	chatStore,
	type KeptAnswers,
	subscribeTo,
	useKeptAnswers,
} from "./chat-store.ts";
import { outcomeOf } from "./draft.ts";
import type { Head, Outcome, Request } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import { type Answer, type Pick, readsAs, showsTypedField } from "./request-card.tsx";

type PageHost = ReturnType<typeof useHost>;

/** The last answer of this page in one chat: the session and request as read, and what came of it (`null`: on its way). */
export type LastAnswer = {
	readonly session: string;
	readonly request: Request;
	/** What the owner picked: an accepted answer has no record, and its card still shows it until the question goes. */
	readonly picks: readonly Pick[];
	readonly outcome: Outcome | null;
};

/** One typed answer paired with the question text it belongs to. */
export type TypedPart = {
	readonly question: string;
	readonly text: string;
};

/** One typed answer that is not open in a card showing its field and is neither accepted nor on its way. */
export type UnsentAnswer = {
	readonly key: string;
	readonly kind: "unsent" | "unconfirmed";
	readonly parts: readonly TypedPart[];
};

/** One chat address with an answer of this page on its way or with an unclosed failure. */
export type OpenAnswer = { readonly address: string; readonly answer: "sending" | "notice" };

const web = plugin(hcChatPlugin.name);

/** The addresses with an unsettled answer of this page (a new slot name for each new shape). */
export const OpenAnswersSlot = web.pageSlot<readonly OpenAnswer[]>("question-open-answers", { initial: [] });

/** The last answer attempt of each chat, by its address (new slot name with `picks`). */
export const AnswerSlot = web.pageSlot<LastAnswer | undefined>("question-last-answer", { initial: undefined });

/** What a page tells of an answer whose own page is gone, or that another tab sent: nothing here knows a cause. */
const NOT_KNOWN: Outcome = { result: "unconfirmed", why: "bridge", reason: "" };

/** Takes over the last answer of `address`, and keeps `OpenAnswersSlot` in step. */
function setLast(host: PageHost, address: string, last: LastAnswer | undefined): void {
	slotOf(host, AnswerSlot, address).set(last);
	slotOf(host, OpenAnswersSlot).set((before) => {
		const others = before.filter((item) => item.address !== address);
		if (last === undefined || last.outcome?.result === "accepted") return others;
		return [...others, { address, answer: last.outcome === null ? "sending" : "notice" }];
	});
}

/** Closes the last-answer notice of `address`. */
export function clearAnswer(host: PageHost, address: string): void {
	setLast(host, address, undefined);
}

/** Drops the answer `key` of `store`; of one that was sent, only the texts of `kind`: its lock stays. */
export function dropPick(store: ChatStore, key: string, kind?: "unsent" | "unconfirmed"): void {
	const kept = store.answers()[key];
	if (kept === undefined) return;
	if (!kept.sent) {
		store.dropAnswer(kept);
		return;
	}
	const picks = kept.picks.map((pick) =>
		kind === undefined || (kind === "unconfirmed" ? pick.other : !pick.other) ? { ...pick, text: "" } : pick,
	);
	store.keepAnswer({ ...kept, picks });
}

/** Drops all kept answers of `address` without disturbing one on its way or the lock of one that was sent. */
export function clearPicks(host: PageHost, person: string, address: string): void {
	const store = chatStore(host, person, address);
	const last = slotOf(host, AnswerSlot, address).read();
	const sending = sendingKeyOf(last);
	for (const key of Object.keys(store.answers())) if (key !== sending) dropPick(store, key);
	if (last !== undefined && last.outcome !== null && last.request.kind === "question") clearAnswer(host, address);
}

/** The key of the answer of this page that is on its way. */
function sendingKeyOf(last: LastAnswer | undefined): string | undefined {
	return last?.outcome === null ? answerKey(last.session, last.request.id, last.request.digest) : undefined;
}

/** Whether `last` is the answer attempt for `session` and `request` (same session, id, digest, and words). */
export function isLastFor(last: LastAnswer | undefined, session: string, request: Request): boolean {
	return (
		last !== undefined &&
		last.session === session &&
		last.request.id === request.id &&
		last.request.digest === request.digest &&
		readsAs(request, last.request)
	);
}

/** Shared request answer state, card props, and one-time-only dispatch for both the inbox card and the thread foot. */
export function useRequestAnswer(
	person: string,
	address: string,
	of: Owned,
	send: (request: Request, given: Answer, ctx: Context) => Promise<Outcome>,
) {
	const host = useHost();
	const action = useAction(of);
	const [last] = usePageSlot(AnswerSlot, address);
	const { store, answers } = useKeptAnswers(person, address);
	/** The kept answer to exactly `request`, as any tab stored it last. */
	const keptFor = (from: KeptAnswers, session: string, request: Request) => {
		const kept = from[answerKey(session, request.id, request.digest)];
		return kept !== undefined && readsAs(kept.on, request) ? kept : undefined;
	};
	const answer = (session: string, request: Request, given: Answer) => {
		// Read anew: another view of this chat, or another tab, can have answered just before the press.
		if (slotOf(host, AnswerSlot, address).read()?.outcome === null) return;
		const kept = keptFor(store.answers(), session, request);
		// The press was for the answer that the card shows. It shows the new one as soon as the browser tells of it.
		if (kept?.sent || kept !== keptFor(answers, session, request)) return;
		void action.run(async (ctx) => {
			const made = { session, request, picks: kept?.picks ?? [] };
			setLast(host, address, { ...made, outcome: null });
			if (kept !== undefined) {
				// Before it goes, and with the draft gone first: a reload never finds a draft of a sent answer, also when a
				// full storage has no room for the mark.
				store.dropAnswer(kept);
				store.keepAnswer({ ...kept, sent: true });
			}
			const outcome = await outcomeOf(send(request, given, ctx));
			// Read anew: the owner can have dropped its words in another tab. When the browser had no room for the mark,
			// another tab can also have typed or sent other words since, which this outcome is not about.
			const now = keptFor(store.answers(), session, request);
			const isIt = now?.sent && now.picks.every(({ text }, at) => text === "" || text === made.picks[at]?.text);
			if (isIt && outcome.result === "accepted") store.dropAnswer(now);
			if (isIt && outcome.result === "refused") store.keepAnswer({ ...now, sent: false });
			setLast(host, address, { ...made, outcome });
		});
	};
	const cardProps = (session: string, request: Request) => {
		const kept = keptFor(answers, session, request);
		const own = isLastFor(last, session, request) ? last : undefined;
		// After a refusal here, another tab can have sent it.
		const isNotKnown = kept?.sent === true && (own === undefined || own.outcome?.result === "refused");
		return {
			request,
			picks: (own?.outcome?.result === "accepted" ? own.picks : kept?.picks) ?? [],
			onPick: (picks: readonly Pick[], at: number) => {
				// Read anew: another tab can have sent the answer, or changed another question.
				const { sent, picks: now = picks } = keptFor(store.answers(), session, request) ?? {};
				if (!sent) store.keepAnswer({ session, on: request, picks: now.with(at, picks[at]!), sent: false });
			},
			sending: last?.outcome === null,
			outcome: isNotKnown ? NOT_KNOWN : (own?.outcome ?? undefined),
			onAnswer: (given: Answer) => answer(session, request, given),
		};
	};
	return { last, clearLast: () => clearAnswer(host, address), cardProps };
}

/** Whether an answer sent from here is on its way or has an unclosed failure notice (`address === ""` checks any chat). */
export function hasUnsettledAnswer(host: PageHost, address: string): boolean {
	const open = slotOf(host, OpenAnswersSlot).read();
	return address === "" ? open.length > 0 : open.some((item) => item.address === address);
}

/** Requests of `head` that currently show an editable typed-answer field in the thread foot. */
export function activeTypedOf(
	head: Head | null,
	live: boolean,
): readonly { readonly key: string; readonly request: Request }[] {
	if (!live || head === null || head.guessed) return [];
	return head.requests
		.filter(showsTypedField)
		.map((request) => ({ key: answerKey(head.session, request.id, request.digest), request }));
}

/** Whether `address` holds at least one visible kept typed answer (draft or unconfirmed, not on its way). */
export function hasKeptAnswers(host: PageHost, person: string, address: string): boolean {
	const last = slotOf(host, AnswerSlot, address).read();
	return unsentOf(chatStore(host, person, address).answers(), [], last).length > 0;
}

/** The addresses with a kept typed answer or an unclosed failure. */
export function useAnswerAddresses(person: string): readonly string[] {
	const host = useHost();
	const [open] = usePageSlot(OpenAnswersSlot);
	const subscribe = useCallback((changed: () => void) => subscribeTo(host, changed), [host]);
	// As one text, which stays the same while the owner types in a box. No address has a space.
	const kept = useSyncExternalStore(subscribe, () =>
		answerAddresses(host, person)
			.filter((address) => hasKeptAnswers(host, person, address))
			.join(" "),
	);
	const notices = open.filter(({ answer }) => answer === "notice").map(({ address }) => address);
	return [...new Set([...notices, ...kept.split(" ").filter((address) => address !== "")])];
}

/**
 * Forgets each answer without words whose question no longer waits (`active`: the keys of those that do), such as one
 * that the owner answered in the terminal: nothing shows it, so nobody could drop it. A lock stays.
 */
export function forgetPicks(store: ChatStore, active: readonly string[]): void {
	for (const [key, kept] of Object.entries(store.answers())) {
		const hasWords = kept.picks.some(({ text }) => text.trim() !== "");
		if (!kept.sent && !hasWords && !active.includes(key)) store.dropAnswer(kept);
	}
}

/**
 * One rule for inbox rows, the thread foot, missing terminals, and the departed-Commandr notice:
 * - on its way (`last.outcome === null`): omitted; an accepted one has no record
 * - open in an `active` card whose typed field is shown: omitted
 * - unknown outcome (`sent`): sent parts (`pick.other`) are `kind: "unconfirmed"`, while struck-through parts that were
 *   not sent (`!pick.other`) stay `kind: "unsent"`
 * - otherwise: `kind: "unsent"`
 */
export function unsentOf(
	kept: KeptAnswers,
	active: readonly { readonly key: string; readonly request: Request }[],
	last?: LastAnswer,
): readonly UnsentAnswer[] {
	const sendingKey = sendingKeyOf(last);
	const out: UnsentAnswer[] = [];
	for (const [key, entry] of Object.entries(kept)) {
		if (key === sendingKey) continue;
		if (active.some((shown) => shown.key === key && readsAs(entry.on, shown.request))) continue;
		const unconfirmed: TypedPart[] = [];
		const unsent: TypedPart[] = [];
		for (let index = 0; index < entry.picks.length; index += 1) {
			const pick = entry.picks[index];
			const text = pick?.text ?? "";
			if (text.trim() === "") continue;
			const asked = entry.on.questions[index];
			const question = asked?.text || asked?.header || entry.on.summary;
			if (entry.sent && pick?.other) unconfirmed.push({ question, text });
			else unsent.push({ question, text });
		}
		if (unconfirmed.length > 0) out.push({ key, kind: "unconfirmed", parts: unconfirmed });
		if (unsent.length > 0) out.push({ key, kind: "unsent", parts: unsent });
	}
	return out;
}
