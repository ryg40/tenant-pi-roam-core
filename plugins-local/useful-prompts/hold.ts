// The page's name, and what it keeps for the person on this device.

import { oneOf } from "@earendil-works/pi-roam/v1";
import { homePath, plugin, useMe } from "@earendil-works/pi-roam/v1/web";
import { usefulPromptsPlugin } from "./plugin.ts";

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

/** The entry whose text shows. */
export type ShownText = {
	readonly name: string;
	/** `original`: the text of the source, in place of the adapted one. */
	readonly of: "text" | "original";
	/** The text in the field, as the person changed it. It is not kept on the device. */
	readonly text: string;
};

/** The entry whose text shows; `null`: none. */
export const Shown = slots.pageSlot<ShownText | null>("shown", { initial: null });

/** Whether the block of the rail is folded to its heading. */
export const BlockFold = slots.pageSlot<"open" | "folded">("block", {
	initial: "open",
	stored: { version: 1, schema: oneOf("open", "folded") },
});

/** Whether the person is an owner: the block, the link and the command are for owners. The texts are no secret. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}
