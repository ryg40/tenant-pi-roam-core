// Which message box a text from outside of the chats goes to: that of the agent that the asker names. Without a name, that
// of the chat that the owner sees, and of several the one used last; without one, that of the chat that was used last. Each
// chat on the page tells of itself here.

import type { Host, Principal } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHost } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useId, useLayoutEffect, useState } from "react";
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
	/** `hidden`: on the page, but in a folded page or behind another view. Of those `gone`, only the one used last stays. */
	readonly state: "shown" | "hidden" | "gone";
};

/** The one used last at the end. To open a chat is a use of it. */
export const BoxesSlot = plugin(hcChatPlugin.name).pageSlot<readonly OpenBox[]>("open-boxes", { initial: [] });

/** The box that a text goes to, of the chat of `address` if it names one; `undefined`: it was not on this page yet. */
export function targetOf(boxes: readonly OpenBox[], address?: string): OpenBox | undefined {
	const own = address === undefined ? boxes : boxes.filter((one) => one.address === address);
	return own.findLast(({ state }) => state === "shown") ?? own.at(-1);
}

/**
 * Tells of the chat of `address` with `agent` while it is on the page. `part`: an element in it. `head`: `null` until it is
 * read.
 */
export function useOpenBox(
	part: RefObject<HTMLElement | null>,
	address: string,
	name: string,
	agent: Agent | undefined,
	head: Head | null,
): void {
	const host = useHost();
	const id = useId();
	const isSeen = useIsSeen(part);
	const shut = shutOf(head);
	const terminal = head?.terminal ?? "";
	const agentName = agent?.name || agent?.title || "";
	const space = agent?.space ?? "";
	useLayoutEffect(() => {
		const home = { terminal, name: agentName, space };
		const box: OpenBox = { id, address, name, home, shut, state: isSeen ? "shown" : "hidden" };
		slotOf(host, BoxesSlot).set((before) =>
			before.some((one) => one.id === id && one.state !== "gone")
				? before.map((one) => (one.id === id ? box : one))
				: [...before.filter((one) => one.id !== id), box],
		);
	}, [host, id, address, name, terminal, agentName, space, shut, isSeen]);
	useLayoutEffect(
		() => () => {
			slotOf(host, BoxesSlot).set((before) => {
				const after = before.map((one) => (one.id === id ? { ...one, state: "gone" as const } : one));
				const last = after.findLast(({ state }) => state === "gone");
				return after.filter((one) => one.state !== "gone" || one === last);
			});
		},
		[host, id],
	);
}

/** Whether the chat around `part` is drawn. A folded page, a covered view and a view behind another one stay on the page. */
function useIsSeen(part: RefObject<HTMLElement | null>): boolean {
	const [isSeen, setSeen] = useState(true);
	useLayoutEffect(() => {
		// Not `part` itself: `tenant.hc-window` hides the head of a chat in a view.
		const chat = part.current!.closest<HTMLElement>("[data-hc-thread]")!;
		// An older Safari cannot tell: there each chat on the page counts.
		const look = () => setSeen(chat.checkVisibility?.({ visibilityProperty: true }) ?? true);
		look();
		// What is folded loses its size. What `tenant.hc-window` covers can keep it, and has this mark.
		const size = new ResizeObserver(look);
		size.observe(chat);
		const mark = new MutationObserver(look);
		mark.observe(document.body, { attributeFilter: ["data-hc-covered"], subtree: true });
		return () => {
			size.disconnect();
			mark.disconnect();
		};
	}, [part]);
	return isSeen;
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
