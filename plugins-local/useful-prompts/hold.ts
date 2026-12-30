// The page's name, what it keeps for the person on this device, and its hold of their stars.

import { nullable, oneOf, str } from "@earendil-works/pi-roam/v1";
import { type Held, homePath, plugin, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import type { SentSaid } from "./coordinator-contract.ts";
import { Filter, NO_FILTER } from "./filter.ts";
import { SHOW_BY, type ShowBy } from "./order.ts";
import { Ratings, type Stars } from "./own.ts";
import type { Finding, FindWhy, Pick } from "./own-finding.ts";
import { usefulPromptsPlugin } from "./plugin.ts";
import type { Version } from "./version.ts";

/** The page of the prompts. */
export const PromptsApp = usefulPromptsPlugin.app("prompts");

/** Its address. */
export const PAGE = homePath([], PromptsApp);

const slots = plugin(usefulPromptsPlugin.name);

/** What stands in the search: it stays when the rail folds, or when the person goes to the page. */
export const Query = slots.pageSlot<string>("query", { initial: "" });

/** The groups of the list, in the order of the switch. */
export const GROUPS = ["all", "prompt", "concept"] as const;

/** One of them: a kind of entries, or all. */
export type GroupShown = (typeof GROUPS)[number];

/** The group that shows. */
export const Group = slots.pageSlot<GroupShown>("group", {
	initial: "all",
	stored: { version: 1, schema: oneOf(...GROUPS) },
});

/** How the list is sorted into groups. */
export const ShownBy = slots.pageSlot<ShowBy>("show-by", {
	initial: "topic",
	stored: { version: 1, schema: oneOf(...SHOW_BY) },
});

/** The filters. */
export const Filters = slots.pageSlot<Filter>("filter", {
	initial: NO_FILTER,
	stored: { version: 1, schema: Filter },
});

/** The names of the selected entries, each one time, in the order in which the person selected them. */
export const Selected = slots.pageSlot<readonly string[]>("selected", { initial: [] });

/** The name of the entry whose text shows; `null`: none. */
export const Opened = slots.pageSlot<string | null>("opened", { initial: null });

/** What the person chose and changed, by the name of the entry: it stays when another row opens. */
export const Versions = slots.pageSlot<Readonly<Record<string, Version>>>("versions", { initial: {} });

/** Whether the block of the rail is folded to its heading. */
export const BlockFold = slots.pageSlot<"open" | "folded">("block", {
	initial: "open",
	stored: { version: 1, schema: oneOf("open", "folded") },
});

/** What the person wants an agent to do, as they typed it in the Prompt Builder. */
export const Request = slots.pageSlot<string>("request", { initial: "" });

/** What came of the last press on "Find prompts". `at`: the chosen prompts at the press; `lost`: no answer came. */
export type Found =
	| { readonly kind: "idle" | "taken" | "stopped" | "lost" }
	| { readonly kind: "working"; readonly id: string; readonly at: readonly string[] }
	| { readonly kind: "failed"; readonly why: FindWhy }
	| { readonly kind: "done"; readonly picks: readonly Pick[]; readonly at: readonly string[] };

/** What came of the last press on "Find prompts". */
export const FoundSlot = slots.pageSlot<Found>("found", { initial: { kind: "idle" } });

/** Why the model chose an entry, by its name. */
export const Reasons = slots.pageSlot<Readonly<Record<string, string>>>("reasons", { initial: {} });

/** Whether the Prompt Builder is folded to its heading; `first`: as the page opens it. */
export const BuilderFold = slots.pageSlot<"first" | "open" | "folded">("builder", { initial: "first" });

/** The address of the coordinator that the person chose; `null`: none. */
export const SendTo = slots.pageSlot<string | null>("send-to", {
	initial: null,
	stored: { version: 1, schema: nullable(str()) },
});

/** The last press on "Send to …". `said`: what came of it; `null`: nobody knows yet. */
export type LastSend = { readonly address: string; readonly text: string; readonly said: SentSaid | null };

/** The last press on "Send to …": it stays when its button goes, or when the person goes to another page. */
export const LastSendSlot = slots.pageSlot<LastSend | null>("last-send", { initial: null });

/** "Find prompts" as a component holds it for a call. */
export type HeldFinding = Held<typeof Finding, readonly ["model"]>;

/** The stars as a component holds them for a call. */
export type HeldRatings = Held<typeof Ratings, readonly ["ratings"]>;

/** The stars of the person. */
export type MyStars =
	| { readonly kind: "loading" }
	| { readonly kind: "failed" }
	| { readonly kind: "ready"; readonly held: HeldRatings; readonly rated: ReadonlyMap<string, Stars> };

/** The stars of the person, live: a change on another page shows here too. */
export function useMyStars(): MyStars {
	const hold = useHeld(Ratings, {}, ["ratings"]);
	return useMemo(() => {
		switch (hold.kind) {
			case "loading":
				return hold;
			case "unavailable":
			case "failed":
				return { kind: "failed" };
			case "ready":
				return {
					kind: "ready",
					held: hold.held,
					rated: new Map(hold.held.data.ratings.rows.map(({ name, stars }) => [name, stars])),
				};
			default: {
				const _exhaustive: never = hold;
				return _exhaustive;
			}
		}
	}, [hold]);
}

/** Whether the person is an owner: the block, the link and the command are for owners. The texts are no secret, and the server gives the stars to owners only. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}
