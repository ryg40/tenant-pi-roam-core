// The component `to-coordinator` (`coordinator-contract.ts`): another plugin sends a text to a coordinator as one message.
// It goes the way of the message box (`draft.ts`), also when no chat is on the page: the chat of the coordinator is read
// first, and what it shows at that moment decides. A press sends one time or not at all, and nothing here sends again. It
// waits in the page and not in the button, so the person can go to another page meanwhile.

import { uuidv7 } from "@earendil-works/pi-roam/v1";
import {
	plugin,
	slotOf,
	useAction,
	useHeld,
	useHost,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useSyncExternalStore } from "react";
import { type Chat, chatStore, isOpen, subscribeTo } from "./chat-store.ts";
import type { SentSaid, ToCoordinators } from "./coordinator-contract.ts";
import { isBlank, isTooLong, sendBeside } from "./draft.ts";
import { isTerminalGone } from "./ended.ts";
import { offersChat } from "./harnesses.ts";
import { isListRead, LIST_READ, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { BoxesSlot, targetOf } from "./open-box.ts";
import { HcList, HcThread, type Head, type ListedAgent, listedAgentIn, spaceLedBy } from "./own.ts";
import { hcChatPlugin } from "./plugin.ts";
import { outcomeText } from "./words.ts";

/** A press whose message did not go yet. */
type Press = {
	readonly id: string;
	/** When it was, in milliseconds. */
	readonly at: number;
	readonly address: string;
	/** What the person calls the coordinator. */
	readonly space: string;
	readonly text: string;
};

const web = plugin(hcChatPlugin.name);

/** The presses that `CoordinatorSends` did not take yet. */
const PressesSlot = web.pageSlot<readonly Press[]>("to-coordinator-presses", { initial: [] });

/**
 * What came of the press with the id of the part; `null`: nobody knows yet. What sends can be of a newer version of the
 * plugin than the button, so the two meet here only.
 */
const PressSaidSlot = web.pageSlot<SentSaid | null>("to-coordinator-said", { initial: null });

const AGENTS = ["agents"] as const;
const HEAD = ["head"] as const;
const NONE: readonly ListedAgent[] = [];

/** How long the chat may take to be read, as for an answer from the inbox: a text never goes long after its press. */
const READ_MS = 12_000;

/** The component `to-coordinator`. */
export function ToCoordinatorView({ children }: { readonly children: (to: ToCoordinators | undefined) => ReactNode }) {
	const host = useHost();
	const me = useMe();
	const online = useOnline();
	const { t } = useMessages(messages);
	const [boxes] = usePageSlot(BoxesSlot);
	const person = me?.kind === "person" && me.owner ? me.person : undefined;
	const list = useHeld(HcList, person === undefined ? undefined : {}, AGENTS);
	const agents = list.kind === "ready" ? list.held.data.agents.rows : NONE;
	const coordinators = useMemo(() => agents.filter(isCoordinator).sort((a, b) => a.order - b.order), [agents]);
	const kept = useKept(person, coordinators);
	const all = coordinators.map((agent, at) => {
		const { address, name, title, state } = agent;
		const why = online ? (state === "blocked" ? "answerFirst" : kept[at]) : "to.offline";
		return { address, name: name || title || address, space: spaceLedBy(agent), shut: why && t(why) };
	});
	const here = targetOf(boxes.filter((box) => all.some(({ address }) => address === box.address)));
	const send: ToCoordinators["send"] = (address, text, onSaid) => {
		const space = all.find((one) => one.address === address)?.space;
		if (space === undefined || text.trim() === "") {
			const why = t(space === undefined ? "to.gone" : "to.empty");
			return onSaid({ kind: "refused", words: t("to.refused", { space: space ?? address, why }) });
		}
		const id = uuidv7();
		const outcome = slotOf(host, PressSaidSlot, id);
		const stop = outcome.subscribe(() => {
			const said = outcome.read();
			if (said === null) return;
			stop();
			outcome.remove();
			onSaid(said);
		});
		slotOf(host, PressesSlot).set((before) => [...before, { id, at: Date.now(), address, space, text }]);
	};
	const usual = here?.address ?? (all.length === 1 ? all[0]?.address : undefined);
	return children(person === undefined ? undefined : { all, usual, send });
}

/** Sends what the person pressed. It stands on every page, so a button that goes takes no press with it. It draws nothing. */
export function CoordinatorSends() {
	const me = useMe();
	const [presses] = usePageSlot(PressesSlot);
	if (me?.kind !== "person" || !me.owner) return null;
	return presses.map((press) => <Sending key={press.id} person={me.person} press={press} />);
}

/** Whether `agent` leads a space, and has a chat in this edition. */
function isCoordinator({ role, program }: ListedAgent): boolean {
	return role === "coordinator" && offersChat(program);
}

/** For each of `coordinators`, what this browser keeps in its chat that comes before a message; `undefined`: nothing. */
function useKept(person: string | undefined, coordinators: readonly ListedAgent[]) {
	const host = useHost();
	const stores = useMemo(
		() => (person === undefined ? [] : coordinators.map(({ address }) => chatStore(host, person, address))),
		[host, person, coordinators],
	);
	const subscribe = useCallback((changed: () => void) => subscribeTo(host, changed), [host]);
	// The same array while nothing changed: a key in a message box draws nothing here.
	const read = useMemo(() => {
		let last: readonly ReturnType<typeof keptIn>[] = [];
		return () => {
			const next = stores.map((store) => keptIn(store.read()));
			if (next.length !== last.length || next.some((mark, at) => mark !== last[at])) last = next;
			return last;
		};
	}, [stores]);
	return useSyncExternalStore(subscribe, read);
}

/** Why `chat` takes no message beside its own ones. */
function keptIn(chat: Chat): "to.unsettled" | "to.written" | undefined {
	if (chat.sends.some(isOpen)) return "to.unsettled";
	return isBlank(chat) ? undefined : "to.written";
}

/** Reads the chat of one press, then sends its text or refuses it, one time. It draws nothing. */
function Sending({
	press: { id, at, address, space, text },
	person,
}: {
	readonly press: Press;
	readonly person: string;
}) {
	const host = useHost();
	const online = useOnline();
	const { t } = useMessages(messages);
	const thread = useHeld(HcThread, { address }, HEAD);
	const list = useHeld(HcList, {}, LIST_READ);
	const held = thread.kind === "ready" ? thread.held : undefined;
	const head = held?.data.head;
	const { meta, agents } = list.kind === "ready" ? list.held.data : {};
	const action = useAction(held);
	const isRead =
		!online ||
		((thread.kind === "ready" ? head !== undefined && !isUnread(head) : thread.kind !== "loading") &&
			isListRead(list));
	const onEnd = (said: SentSaid) => slotOf(host, PressSaidSlot, id).set(said);
	const refuse = (why: string) => onEnd({ kind: "refused", words: t("to.refused", { space, why }) });
	const go = useEffectEvent(() => {
		// Taken before anything goes: this can mount again with a new version of the plugin, and then finds no press.
		const presses = slotOf(host, PressesSlot);
		if (!presses.read().some((press) => press.id === id)) return;
		presses.set((before) => before.filter((press) => press.id !== id));
		if (!online) return refuse(t("to.offline"));
		if (held === undefined || head === undefined) return refuse(t("to.notRead"));
		void action.overlap(async (ctx) => {
			const why = refusalOf(head, text);
			if (why !== undefined) return refuse(t(why));
			// Another terminal can have the address now, or the list was read again and has the agent of another space there.
			const agent = listedAgentIn(meta, agents?.rows ?? NONE, address, head.terminal);
			if (agent === undefined || !isCoordinator(agent) || spaceLedBy(agent) !== space) return refuse(t("to.gone"));
			// Read at the send, in one step with it: another tab or another press can have been faster.
			const kept = keptIn(chatStore(host, person, address).read());
			if (kept !== undefined) return refuse(t(kept));
			const home = { terminal: head.terminal, name: agent.name || agent.title, space: agent.space };
			const outcome = await sendBeside(host, person, address, home, head, text, held.plain, ctx);
			if (outcome === undefined) return refuse(t("noRoom"));
			switch (outcome.result) {
				case "accepted":
					return onEnd({ kind: "sent", words: t("to.sent", space) });
				case "refused":
					return refuse(outcomeText(outcome, t));
				case "unconfirmed":
					return onEnd({ kind: "unknown", words: t("to.unknown", { space, why: outcomeText(outcome, t) }) });
			}
		});
	});
	useEffect(() => {
		if (isRead) go();
	}, [isRead]);
	useEffect(() => {
		const timer = setTimeout(() => go(), at + READ_MS - Date.now());
		return () => clearTimeout(timer);
	}, [at]);
	return null;
}

/** Whether the chat is still on its way. One without a session stays so, and says that it takes no text. */
function isUnread({ link, write }: Head): boolean {
	return link === "connecting" && (write === "unknown" || write === "yes");
}

/** Why the chat of `head` takes no `text` now, as the message box decides it (`composer.tsx`). */
function refusalOf(head: Head, text: string) {
	if (isTerminalGone(head)) return "to.ended";
	if (head.write !== "yes" && head.write !== "unknown") return "why.read_only";
	if (head.link !== "live" || head.write !== "yes") return "to.notRead";
	if (head.state === "blocked") return "answerFirst";
	if (head.commandWaits) return "commandWaits";
	return isTooLong(text) ? "why.too_long" : undefined;
}
