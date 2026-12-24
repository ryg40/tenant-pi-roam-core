// What an owner wrote and Walkr does not hold. Walkr keeps the first answer, and that can be another one than the one on
// this page: words go away here only when Walkr holds exactly them, each comment, pick and note for itself.

import type { CompareWords, FeedbackWords, ItemWords } from "./slots.ts";
import type { Asks, CompareResult, Feedback, Item } from "./walkr-own.ts";

/** The parts of an answer to a Compare session that `result` does not hold. */
export function unsentOfCompare({ chosen, pick, comments, note }: CompareWords, result: CompareResult) {
	return {
		/** `undefined`: nothing picked, or the pick that Walkr holds. `null`: no option fits. */
		pick: chosen && pick !== result.pick ? pick : undefined,
		comments: comments.filter(
			({ id, text }) => isText(text) && text !== result.comments.find((held) => held.id === id)?.text,
		),
		note: isText(note) && note !== result.note ? note : "",
	};
}

/** The parts of an answer to `item` that its closed round does not hold; `null`: none, or its form still shows them. */
export function unsentOfItem({ round, pick, comment }: ItemWords, item: Item) {
	if (round === item.round && isOpen(item)) return null;
	const held = responseIn(item, round);
	const left = {
		pick: pick === (held?.pick ?? null) ? null : pick,
		comment: isText(comment) && comment !== held?.comment ? comment : "",
	};
	return left.pick === null && left.comment === "" ? null : left;
}

/** Whether `item` waits for the owner. */
export function isOpen({ status, now }: Item): boolean {
	return status === "open" && now.response === null;
}

/** What Walkr holds as the answer to `round` of `item`. */
export function responseIn(item: Item, round: number): Asks["response"] {
	return (round === item.round ? item.now : item.before.find((asks) => asks.round === round))?.response ?? null;
}

/** Whether Walkr holds `note` in `held`: it puts the note of each answer below those before it (`feedback-store.js`). */
export function holdsNote(held: string | null, note: string): boolean {
	return `\n\n${held ?? ""}\n\n`.includes(`\n\n${note}\n\n`);
}

/** `words` without the items that Walkr holds as they are; the same `words` when it holds none. */
export function withoutHeld(words: FeedbackWords, { items }: Feedback): FeedbackWords {
	const left = words.items.filter((each) => {
		const item = items.find(({ id }) => id === each.id);
		return item === undefined || (each.round === item.round && isOpen(item)) || unsentOfItem(each, item) !== null;
	});
	return left.length === words.items.length ? words : { ...words, items: left };
}

/** Whether `text` says something: Walkr keeps no comment and no note of spaces alone. */
export function isText(text: string): boolean {
	return text.trim() !== "";
}
