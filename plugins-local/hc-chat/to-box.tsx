// The component `to-box` (`box-contract.ts`): another plugin's way to the message box of a chat. The text goes the way of the
// owner's own words, so all tabs of the browser show it. Nothing is sent, and a refusal puts nothing in.

import { useAction, useHeld, useHost, useMe, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import type { BoxOfChat, PutSaid } from "./box-contract.ts";
import { addToBox } from "./draft.ts";
import { hasEnded } from "./ended.ts";
import { LIST_READ, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { BoxesSlot, type OpenBox, targetOf } from "./open-box.ts";
import { HcList, HcTerminals, type ListedAgent, type ListMeta, type Terminal } from "./own.ts";

/** A text for a chat that is not on the page: it waits until hc says how its terminal and its agent are. */
type Waiting = {
	readonly id: number;
	readonly box: OpenBox;
	readonly text: string;
	readonly onSaid: (said: PutSaid) => void;
};

/** Why a chat that is not on the page takes no text now. */
type Away = "offline" | "noList" | "unread" | "ended" | "noAgent" | "blocked";

/** The component `to-box`. */
export function ToBoxView({
	address,
	children,
}: {
	readonly address?: string;
	readonly children: (box: BoxOfChat | undefined) => ReactNode;
}) {
	const host = useHost();
	const me = useMe();
	const { t } = useMessages(messages);
	const [boxes] = usePageSlot(BoxesSlot);
	const [waiting, setWaiting] = useState<readonly Waiting[]>([]);
	const count = useRef(0);
	const person = me?.kind === "person" && me.owner ? me.person : undefined;
	const target = targetOf(boxes, address);
	const refuse = ({ name }: OpenBox, why: string): PutSaid => ({
		isIn: false,
		words: t("box.refused", { chat: name, why }),
	});
	const add = (box: OpenBox, text: string, person: string): PutSaid => {
		const added = addToBox(host, person, box.address, box.home, text);
		if (added === "unsettled" || added === "noRoom" || added === "otherTerminal")
			return refuse(box, t(`box.${added}`));
		return { isIn: true, words: t(`box.${added}`, box.name) };
	};
	const putFor =
		(person: string): BoxOfChat["put"] =>
		(text, onSaid) => {
			if (target === undefined) return onSaid({ isIn: false, words: t("box.none") });
			if (text.trim() === "") return onSaid(refuse(target, t("box.empty")));
			const { state, shut } = target;
			if (state !== "gone")
				return onSaid(shut === undefined ? add(target, text, person) : refuse(target, t(`box.${shut}`)));
			// Only a wait of the agent can be over: an ended terminal never comes back, and hc does not say the other two.
			if (shut !== undefined && shut !== "blocked")
				return onSaid(refuse(target, t(shut === "readOnly" ? "box.wasReadOnly" : `box.${shut}`)));
			setWaiting((before) => [...before, { id: ++count.current, box: target, text, onSaid }]);
		};
	// One place in the tree for every reader: `children` stay as they are when `me` comes.
	return (
		<>
			{children(person === undefined ? undefined : { chat: target?.name, put: putFor(person) })}
			{person === undefined
				? null
				: waiting.map(({ id, box, text, onSaid }) => (
						<Asked
							box={box}
							key={id}
							onAnswer={(why) => {
								setWaiting((before) => before.filter((one) => one.id !== id));
								onSaid(why === undefined ? add(box, text, person) : refuse(box, t(`box.${why}`)));
							}}
						/>
					))}
		</>
	);
}

/** Asks hc one time how the chat of `box` is now; `undefined`: it takes a text. It draws nothing. */
function Asked({ box, onAnswer }: { readonly box: OpenBox; readonly onAnswer: (why: Away | undefined) => void }) {
	const online = useOnline();
	const list = useHeld(HcList, {}, LIST_READ);
	const known = useHeld(HcTerminals, {}, []);
	const ready = list.kind === "ready" ? list.held.data : undefined;
	const meta = ready?.meta;
	const agents = ready?.agents.rows;
	const terminals = known.kind === "ready" ? known.held : undefined;
	const action = useAction(terminals);
	const isRead =
		!online || (known.kind !== "loading" && (meta === undefined ? list.kind !== "loading" : meta.kind !== "reading"));
	const isAsked = useRef(false);
	const ask = useEffectEvent(async () => {
		if (isAsked.current) return;
		isAsked.current = true;
		if (!online) return onAnswer("offline");
		// After the list: a terminal that is still the same one had the address in the list too.
		const read = await action.overlap((ctx) => terminals?.plain.read({}, ctx) ?? null);
		onAnswer(awayOf(box, meta, agents, read.kind === "done" ? read.value : null));
	});
	useEffect(() => {
		if (isRead) void ask();
	}, [isRead]);
	return null;
}

/** Why the chat of `box` takes no text, as the list and then the terminals of hc say. */
function awayOf(
	{ address, home }: OpenBox,
	meta: ListMeta | undefined,
	agents: readonly ListedAgent[] | undefined,
	terminals: Terminal[] | null,
): Away | undefined {
	if (meta?.kind !== "list" || meta.problem !== null || agents === undefined || terminals === null) return "noList";
	if (hasEnded(address, home.terminal, terminals)) return "ended";
	const isSame = terminals.some((each) => each.address === address && each.terminal === home.terminal);
	if (!isSame) return "unread";
	const agent = agents.find((each) => each.address === address);
	if (agent === undefined) return "noAgent";
	return agent.state === "blocked" ? "blocked" : undefined;
}
