// Which terminal the texts of a chat are for. hc never gives an address to a second terminal, but a new core of hc counts
// from `t1` again. So the chat that shows notes its terminal beside its texts, and texts of an earlier terminal leave the
// box for a place of their own, where the inbox shows them (`ended-view.tsx`).

import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { isAfter, useChatStore } from "./chat-store.ts";
import { isBlank } from "./draft.ts";
import { LIST_READ } from "./hold.ts";
import { HcList, listedAgentIn } from "./own.ts";

/**
 * Keeps the texts at `address` for `terminal`, which the page shows there (`Head`). It draws nothing. It stands before the
 * box, so that no text of an earlier terminal shows there.
 */
export function KeptFor({
	address,
	person,
	terminal,
}: {
	readonly address: string;
	readonly person: string;
	readonly terminal: string;
}) {
	const { store, chat } = useChatStore(person, address);
	const held = useHeld(HcList, {}, LIST_READ);
	const agent =
		held.kind === "ready"
			? listedAgentIn(held.held.data.meta, held.held.data.agents.rows, address, terminal)
			: undefined;
	const name = agent?.name || agent?.title || "";
	const space = agent?.space ?? "";
	const isUnused = isBlank(chat);
	useLayoutEffect(() => {
		if (terminal === "") return;
		const before = store.home();
		const now = { terminal, name, space };
		if (isUnused) {
			if (before !== undefined) store.setHome(undefined);
		} else if (before === undefined) store.setHome(now);
		// A tab that slept can still show the earlier terminal: the texts of the newer one stay in the box.
		else if (isAfter(now, before)) store.setAside(now);
		else if (before.terminal === terminal && before.name === "" && name !== "") store.setHome(now);
	}, [store, isUnused, terminal, name, space]);
	return null;
}
