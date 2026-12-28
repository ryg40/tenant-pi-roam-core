// What an owner picked and typed for the questions of one chat and did not send yet, and the last answer attempt for
// that chat. Kept for the page's life, shared between the inbox card and the thread foot so switching views keeps
// picks, typed text, and one-time-only send guards intact, and replaced or gone questions never drop typed words.

import type { Context } from "@earendil-works/pi-roam/v1";
import { type Owned, plugin, slotOf, useAction, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { outcomeOf } from "./draft.ts";
import type { Head, Outcome, Request } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import { type Answer, type Pick, readsAs, showsTypedField } from "./request-card.tsx";

type PageHost = ReturnType<typeof useHost>;

/** What came of a saved pick set: still a draft, accepted by the agent, or unknown outcome. */
export type PickState =
	| { readonly kind: "draft" }
	| { readonly kind: "answered" }
	| { readonly kind: "unconfirmed"; readonly outcome: Outcome };

/** One saved pick set for a single shown question. */
export type PickEntry = {
	readonly session: string;
	readonly on: Request;
	readonly picks: readonly Pick[];
	readonly state: PickState;
};

/** The picks of one chat, keyed by `pickKey(session, id, digest)`. */
export type Picks = { readonly [key: string]: PickEntry };

/** The last answer of this page in one chat: the session and request as read, and what came of it (`null`: on its way). */
export type LastAnswer = {
	readonly session: string;
	readonly request: Request;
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

/** Identifies one shown question across session, request id, and question digest. */
export function pickKey(session: string, id: string, digest: string): string {
	return `${session}\0${id}\0${digest}`;
}

/** Indexed state of one chat address for missing-answers display and open-answer checks. */
export type PickAddress = {
	readonly address: string;
	readonly visible: boolean;
	readonly answer: "none" | "sending" | "notice";
};

const web = plugin(hcChatPlugin.name);

/** The picks of each chat, by its address (new slot name for the `(session, id, digest)` key shape). */
export const PicksSlot = web.pageSlot<Picks>("question-picks", { initial: {} });

/** Addresses that currently hold a visible kept typed answer or an answer on its way or with an unclosed failure. */
export const PickAddressesSlot = web.pageSlot<readonly PickAddress[]>("question-pick-addresses", { initial: [] });

/** The last answer attempt of each chat, by its address (new slot name with `session`). */
export const AnswerSlot = web.pageSlot<LastAnswer | undefined>("question-answer", { initial: undefined });

function answerState(last: LastAnswer | undefined): PickAddress["answer"] {
	if (last === undefined || last.outcome?.result === "accepted") return "none";
	return last.outcome === null ? "sending" : "notice";
}

/** Keeps `PickAddressesSlot` synced when `address` enters, leaves, or changes visible or answer state. */
function syncPickAddress(host: PageHost, address: string): void {
	const picks = slotOf(host, PicksSlot, address).read();
	const last = slotOf(host, AnswerSlot, address).read();
	const visible = unsentOf(picks, [], last).length > 0;
	const answer = answerState(last);
	const slot = slotOf(host, PickAddressesSlot);
	const current = slot.read();
	const found = current.find((item) => item.address === address);
	if (!visible && answer === "none") {
		if (found !== undefined) slot.set(current.filter((item) => item.address !== address));
		return;
	}
	if (found !== undefined && found.visible === visible && found.answer === answer) return;
	const next: PickAddress = { address, visible, answer };
	slot.set(found === undefined ? [...current, next] : current.map((item) => (item.address === address ? next : item)));
}

/** Closes the last-answer notice of `address` and updates the index. */
export function clearAnswer(host: PageHost, address: string): void {
	slotOf(host, AnswerSlot, address).remove();
	syncPickAddress(host, address);
}

/** Saves `picks` under `(session, request.id, request.digest)` without touching picks of other questions. */
export function savePick(
	host: PageHost,
	address: string,
	session: string,
	request: Request,
	nextPicks: readonly Pick[],
): void {
	const key = pickKey(session, request.id, request.digest);
	const slot = slotOf(host, PicksSlot, address);
	slot.set({
		...slot.read(),
		[key]: { session, on: request, picks: nextPicks, state: { kind: "draft" } },
	});
	syncPickAddress(host, address);
}

/** Drops one saved pick entry (`key`) for `address`; for an unconfirmed entry clears only the dropped `kind` texts and keeps the lock. */
export function dropPick(host: PageHost, address: string, key: string, kind?: "unsent" | "unconfirmed"): void {
	const slot = slotOf(host, PicksSlot, address);
	const current = slot.read();
	const entry = current[key];
	if (entry === undefined) return;
	if (entry.state.kind === "unconfirmed") {
		const picks = entry.picks.map((pick) =>
			kind === undefined || (kind === "unconfirmed" ? pick.other : !pick.other) ? { ...pick, text: "" } : pick,
		);
		slot.set({ ...current, [key]: { ...entry, picks } });
	} else {
		const rest: Record<string, PickEntry> = {};
		for (const [entryKey, item] of Object.entries(current)) {
			if (entryKey !== key) rest[entryKey] = item;
		}
		if (Object.keys(rest).length === 0) slot.remove();
		else slot.set(rest);
	}
	syncPickAddress(host, address);
}

/** Clears all kept typed answers for `address` without disturbing an answer on its way or an unconfirmed lock. */
export function clearPicks(host: PageHost, address: string): void {
	const slot = slotOf(host, PicksSlot, address);
	const current = slot.read();
	const last = slotOf(host, AnswerSlot, address).read();
	const sendingKey = last?.outcome === null ? pickKey(last.session, last.request.id, last.request.digest) : undefined;
	const kept: Record<string, PickEntry> = {};
	for (const [key, entry] of Object.entries(current)) {
		if (key === sendingKey) kept[key] = entry;
		else if (entry.state.kind === "unconfirmed") {
			kept[key] = { ...entry, picks: entry.picks.map((pick) => ({ ...pick, text: "" })) };
		}
	}
	if (Object.keys(kept).length === 0) slot.remove();
	else slot.set(kept);
	if (last !== undefined && last.outcome !== null && last.request.kind === "question") {
		slotOf(host, AnswerSlot, address).remove();
	}
	syncPickAddress(host, address);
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
	address: string,
	of: Owned,
	send: (request: Request, given: Answer, ctx: Context) => Promise<Outcome>,
) {
	const host = useHost();
	const action = useAction(of);
	const [last] = usePageSlot(AnswerSlot, address);
	const lastSlot = slotOf(host, AnswerSlot, address);
	const [picks] = usePageSlot(PicksSlot, address);
	const answer = (session: string, request: Request, given: Answer) => {
		// Read anew: another view of this chat on the page can have answered just before the press.
		if (lastSlot.read()?.outcome === null) return;
		const key = pickKey(session, request.id, request.digest);
		void action.run(async (ctx) => {
			lastSlot.set({ session, request, outcome: null });
			syncPickAddress(host, address);
			const outcome = await outcomeOf(send(request, given, ctx));
			lastSlot.set({ session, request, outcome });
			if (outcome.result !== "refused") {
				const picksSlot = slotOf(host, PicksSlot, address);
				const now = picksSlot.read();
				const made = now[key];
				// Mark only the exact draft that was sent as answered or unconfirmed.
				if (made !== undefined && readsAs(made.on, request)) {
					const state: PickState =
						outcome.result === "accepted" ? { kind: "answered" } : { kind: "unconfirmed", outcome };
					picksSlot.set({ ...now, [key]: { ...made, state } });
				}
			}
			syncPickAddress(host, address);
		});
	};
	const cardProps = (session: string, request: Request) => {
		const key = pickKey(session, request.id, request.digest);
		const made = picks[key];
		const same = made !== undefined && readsAs(made.on, request);
		const outcome = isLastFor(last, session, request)
			? (last?.outcome ?? undefined)
			: same && made.state.kind === "unconfirmed"
				? made.state.outcome
				: undefined;
		return {
			request,
			picks: same ? made.picks : [],
			onPick: (next: readonly Pick[]) => savePick(host, address, session, request, next),
			sending: last?.outcome === null,
			outcome,
			onAnswer: (given: Answer) => answer(session, request, given),
		};
	};
	return { last, clearLast: () => clearAnswer(host, address), picks, answer, cardProps };
}

/** Whether an answer sent from here is on its way or has an unclosed failure notice (`address === ""` checks any chat). */
export function hasUnsettledAnswer(host: PageHost, address: string): boolean {
	if (address !== "") return answerState(slotOf(host, AnswerSlot, address).read()) !== "none";
	return slotOf(host, PickAddressesSlot)
		.read()
		.some((item) => item.answer !== "none");
}

/** Requests of `head` that currently show an editable typed-answer field in the thread foot. */
export function activeTypedOf(
	head: Head | null,
	live: boolean,
): readonly { readonly key: string; readonly request: Request }[] {
	if (!live || head === null || head.guessed) return [];
	return head.requests
		.filter(showsTypedField)
		.map((request) => ({ key: pickKey(head.session, request.id, request.digest), request }));
}

/** Whether `address` holds at least one visible kept typed answer (draft or unconfirmed, not on its way). */
export function hasKeptAnswers(host: PageHost, address: string): boolean {
	return unsentOf(slotOf(host, PicksSlot, address).read(), [], slotOf(host, AnswerSlot, address).read()).length > 0;
}

/**
 * One rule for inbox rows, the thread foot, missing terminals, and the departed-Commandr notice:
 * - accepted or on its way (`last.outcome === null`): omitted
 * - open in an `active` card whose typed field is shown: omitted
 * - unknown outcome (`state.kind === "unconfirmed"` or matching unconfirmed `last`): sent parts (`pick.other`) are
 *   `kind: "unconfirmed"`, while struck-through parts that were not sent (`!pick.other`) stay `kind: "unsent"`
 * - otherwise: `kind: "unsent"`
 */
export function unsentOf(
	picks: Picks,
	active: readonly { readonly key: string; readonly request: Request }[],
	last?: LastAnswer,
): readonly UnsentAnswer[] {
	const sendingKey = last?.outcome === null ? pickKey(last.session, last.request.id, last.request.digest) : undefined;
	const unconfirmedKey =
		last?.outcome?.result === "unconfirmed" ? pickKey(last.session, last.request.id, last.request.digest) : undefined;
	const out: UnsentAnswer[] = [];
	for (const [key, entry] of Object.entries(picks)) {
		if (entry.state.kind === "answered" || key === sendingKey) continue;
		if (active.some((shown) => shown.key === key && readsAs(entry.on, shown.request))) continue;
		const isUnconfirmed = entry.state.kind === "unconfirmed" || key === unconfirmedKey;
		const unconfirmed: TypedPart[] = [];
		const unsent: TypedPart[] = [];
		for (let index = 0; index < entry.picks.length; index += 1) {
			const pick = entry.picks[index];
			const text = pick?.text ?? "";
			if (text.trim() === "") continue;
			const asked = entry.on.questions[index];
			const question = asked?.text || asked?.header || entry.on.summary;
			if (isUnconfirmed && pick?.other) unconfirmed.push({ question, text });
			else unsent.push({ question, text });
		}
		if (unconfirmed.length > 0) out.push({ key, kind: "unconfirmed", parts: unconfirmed });
		if (unsent.length > 0) out.push({ key, kind: "unsent", parts: unsent });
	}
	return out;
}
