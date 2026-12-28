// Which message box a text from outside of the chats goes to: that of the chat that shows, and of several the one that the
// owner used last; without one, that of the chat that was used last. Each chat on the page tells of itself here.

import type { Host, Principal } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHost } from "@earendil-works/pi-roam/v1/web";
import { useId, useLayoutEffect } from "react";
import type { Home } from "./chat-store.ts";
import type { Agent, Head } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";

/** Why a chat takes no text now. */
export type Shut = "unread" | "ended" | "readOnly" | "blocked";

export type OpenBox = {
	/** The view of the chat: two views can show the same one. */
	readonly id: string;
	readonly address: string;
	/** What the head of the chat calls it. */
	readonly name: string;
	/** The terminal that the chat showed. Another one can have the address later. */
	readonly home: Home;
	/** `undefined`: it takes a text. */
	readonly shut: Shut | undefined;
	/** Whether the chat is on the page. Of those that are not, only the one used last stays. */
	readonly shows: boolean;
};

/** The one used last at the end. To open a chat is a use of it. */
export const BoxesSlot = plugin(hcChatPlugin.name).pageSlot<readonly OpenBox[]>("open-boxes", { initial: [] });

/** The box that a text goes to; `undefined`: no chat was on this page yet. */
export function targetOf(boxes: readonly OpenBox[]): OpenBox | undefined {
	return boxes.findLast(({ shows }) => shows) ?? boxes.at(-1);
}

/** Tells of the chat of `address` with `agent` while it is on the page. `head`: `null` until it is read. */
export function useOpenBox(address: string, name: string, agent: Agent | undefined, head: Head | null): void {
	const host = useHost();
	const id = useId();
	const shut = shutOf(head);
	const terminal = head?.terminal ?? "";
	const agentName = agent?.name || agent?.title || "";
	const space = agent?.space ?? "";
	useLayoutEffect(() => {
		const home = { terminal, name: agentName, space };
		const box: OpenBox = { id, address, name, home, shut, shows: true };
		slotOf(host, BoxesSlot).set((before) =>
			before.some((one) => one.id === id && one.shows)
				? before.map((one) => (one.id === id ? box : one))
				: [...before.filter((one) => one.id !== id), box],
		);
	}, [host, id, address, name, terminal, agentName, space, shut]);
	useLayoutEffect(
		() => () => {
			slotOf(host, BoxesSlot).set((before) => {
				const after = before.map((one) => (one.id === id ? { ...one, shows: false } : one));
				const last = after.findLast(({ shows }) => !shows);
				return after.filter((one) => one.shows || one === last);
			});
		},
		[host, id],
	);
}

/** The owner uses the chat of `address`: a press in it, or the focus. */
export function markUsed<P extends Principal>(host: Host<P>, address: string): void {
	const boxes = slotOf(host, BoxesSlot);
	if (boxes.read().at(-1)?.address === address) return;
	boxes.set((before) => [
		...before.filter((one) => one.address !== address),
		...before.filter((one) => one.address === address),
	]);
}

/** As the message box decides whether it is there (`composer.tsx`). */
function shutOf(head: Head | null): Shut | undefined {
	if (head === null) return "unread";
	if (head.link === "ended") return "ended";
	// Without its terminal, nobody can tell later whom a text was for.
	if (head.link === "refused" || head.write === "unknown" || head.terminal === "") return "unread";
	if (head.write !== "yes") return "readOnly";
	return head.state === "blocked" ? "blocked" : undefined;
}
