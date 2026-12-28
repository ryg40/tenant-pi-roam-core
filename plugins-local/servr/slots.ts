// Legacy `CompareDraft` and `FeedbackDraft` page slots kept read-only so `walkr-unsent.tsx` can surface and clear
// drafts saved before Walkr's real UI moved in.

import { arr, bool, int, nullable, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { servrPlugin } from "./plugin.ts";

const slots = plugin(servrPlugin.name);

export const CompareWords = obj({
	/** Whether the owner chose: `pick` is then an option, or `null` for none that fits. */
	chosen: bool(),
	pick: nullable(str()),
	comments: arr(obj({ id: str(), text: str() })),
	note: str(),
	/** Where a round more comes from: `FROM_FEEDBACK` or a suggestion. */
	next: str(),
});

/** Legacy Compare draft words (read-only recovery in `walkr-unsent.tsx`). */
export type CompareWords = Static<typeof CompareWords>;

/** Legacy Compare draft slot (read-only recovery and Discard only). */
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

export const FeedbackWords = obj({ items: arr(ItemWords), note: str() });

/** Legacy Feedback draft words (read-only recovery in `walkr-unsent.tsx`). */
export type FeedbackWords = Static<typeof FeedbackWords>;

/** Legacy Feedback draft slot (read-only recovery and Discard only). */
export const FeedbackDraft = slots.pageSlot<FeedbackWords>("feedback", {
	initial: { items: [], note: "" },
	stored: { version: 1, schema: FeedbackWords, evict: "last" },
});
