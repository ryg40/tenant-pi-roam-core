// What an owner picked and typed for the questions of one chat and did not send yet. Kept for the page's life, not in the
// component: the page can go to another chat meanwhile. It also asks here whether it may leave a chat (`chat-view.tsx`).

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { Request } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import type { Pick } from "./request-card.tsx";

/** The picks by the request's `id`, each with the request that they were made on. */
type Picks = {
	readonly [id: string]: {
		readonly on: Request;
		readonly picks: readonly Pick[];
		/** Whether the agent took them as its answer: they only show then. */
		readonly answered: boolean;
	};
};

/** The picks of each chat, by its address. */
export const PicksSlot = plugin(hcChatPlugin.name).pageSlot<Picks>("picks", { initial: {} });

/** The typed answers in `picks` that the agent did not take, also those whose question is gone. */
export function typedIn(picks: Picks): readonly string[] {
	return Object.values(picks).flatMap(({ picks, answered }) =>
		answered ? [] : picks.map(({ text }) => text).filter((text) => text.trim() !== ""),
	);
}
