// Which stored texts are of a chat whose terminal ended. Only hc can say it, and only of a text that was there before hc
// was asked: an older list lacks a terminal that is newer. An answer stays true, as an ended terminal never comes back.
// A chat that is open has the word of its own stream instead.

import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { type StoredChat, useStoredChats } from "./chat-store.ts";
import { HcTerminals, type Head, type Terminal } from "./own.ts";

/** What hc knew after `asked` had their texts. */
type Answer = { readonly asked: readonly StoredChat[]; readonly terminals: readonly Terminal[] };

/** The places with texts of ended chats. Asks hc anew with each list of the inbox (`listAt`), when there is a text. */
export function useEnded(person: string, listAt: number): readonly StoredChat[] {
	const stored = useStoredChats(person);
	const held = useHeld(HcTerminals, {}, []);
	const terminals = held.kind === "ready" ? held.held : undefined;
	const action = useAction(terminals);
	const [answer, setAnswer] = useState<Answer>();
	const ask = useEffectEvent(() => {
		const asked = stored.filter(({ isAside }) => !isAside);
		if (terminals === undefined || asked.length === 0) return;
		void action.overlap(async (ctx) => {
			const known = await terminals.plain.read({}, ctx);
			if (known !== null) setAnswer({ asked, terminals: known });
		});
	});
	const canAsk = terminals !== undefined;
	// biome-ignore lint/correctness/useExhaustiveDependencies: asks again for each list
	useEffect(() => ask(), [canAsk, listAt]);
	return stored.filter((chat) => chat.isAside || (answer !== undefined && isEnded(chat, answer)));
}

/** Whether `answer` proves that the terminal of `chat` ended. */
function isEnded({ place, address, terminal }: StoredChat, { asked, terminals }: Answer): boolean {
	return (
		asked.some((each) => each.place === place && each.terminal === terminal) && hasEnded(address, terminal, terminals)
	);
}

/** Whether `terminals`, read after `terminal` had `address`, prove that it ended. `terminal`: `null` when nobody noted it. */
export function hasEnded(address: string, terminal: string | null, terminals: readonly Terminal[]): boolean {
	const now = terminals.find((each) => each.address === address);
	if (now !== undefined) return now.ended || (terminal !== null && now.terminal !== "" && now.terminal !== terminal);
	// hc gives no terminal of a machine that is out of reach, or that has another name now.
	return terminals.some((each) => machineOf(each.address) === machineOf(address));
}

/** Whether the terminal of an open chat ended: while the chat was read, or before, when there is nothing to read. */
export function isTerminalGone({ link, problem }: Head): boolean {
	return link === "ended" || (link === "refused" && problem?.code === "no_terminal");
}

/** Whether no agent with a chat is in front in the terminal of an open chat: it ended, or a person stopped it with Ctrl+Z. */
export function isAgentAway({ write }: Head): boolean {
	return write === "unsupported_agent";
}

/** Whether an open chat is the one of the agent in front, also by a guess. Else what it waited for is from before. */
export function isInFront(head: Head): boolean {
	return !isAgentAway(head) && (head.confirmed || head.guessed);
}

/** The machine in `address`; `""` for the one of the Pi. */
function machineOf(address: string): string {
	return address.includes("/") ? address.slice(0, address.indexOf("/")) : "";
}
