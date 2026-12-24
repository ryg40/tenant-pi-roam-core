// What a page keeps for the person: the search, how the options show, and the answers that they write. An answer stays on
// this device until Walkr has it, so a reload or a lost connection takes no word of it.

import { arr, bool, int, nullable, obj, oneOf, type Static, str } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { servrPlugin } from "./plugin.ts";

const slots = plugin(servrPlugin.name);

/** What the reader looks for in Travelr, kept while a hit is open. */
export const Searched = slots.pageSlot<string>("searched", { initial: "" });

/** Whether the options of a comparison stand side by side or one at a time, on this device. */
export const Layout = slots.pageSlot<"side" | "one">("layout", {
	initial: "side",
	stored: { version: 1, schema: oneOf("side", "one") },
});

/** How large the pages of HTML show, in percent, on this device. */
export const Zoom = slots.pageSlot<"100" | "75" | "50">("zoom", {
	initial: "100",
	stored: { version: 1, schema: oneOf("100", "75", "50") },
});

const CompareWords = obj({
	/** Whether the owner chose: `pick` is then an option, or `null` for none that fits. */
	chosen: bool(),
	pick: nullable(str()),
	comments: arr(obj({ id: str(), text: str() })),
	note: str(),
	/** Where a round more comes from: `FROM_FEEDBACK` or a suggestion. */
	next: str(),
});

/** The answer to a Compare session, a part for each session. */
export type CompareWords = Static<typeof CompareWords>;

/** The answers to Compare sessions that Walkr does not have. */
export const CompareDraft = slots.pageSlot<CompareWords>("compare", {
	initial: { chosen: false, pick: null, comments: [], note: "", next: "@feedback" },
	stored: { version: 1, schema: CompareWords, evict: "last" },
});

const ItemWords = obj({
	id: str(),
	/** The words are for this round alone. */
	round: int(),
	pick: nullable(str()),
	comment: str(),
	/** It goes with the others in one answer. */
	together: bool(),
});

/** The answer to one item. */
export type ItemWords = Static<typeof ItemWords>;

const FeedbackWords = obj({ items: arr(ItemWords), note: str() });

/** The answers to a Feedback session, a part for each session. */
export type FeedbackWords = Static<typeof FeedbackWords>;

/** The answers to Feedback sessions that Walkr does not have. */
export const FeedbackDraft = slots.pageSlot<FeedbackWords>("feedback", {
	initial: { items: [], note: "" },
	stored: { version: 1, schema: FeedbackWords, evict: "last" },
});
