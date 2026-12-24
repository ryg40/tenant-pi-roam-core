// The page: the inbox beside the open thread. In a narrow box only one of the two shows, by CSS alone (`chat-view.module.css`):
// both stay as they are when the box changes, with what was typed and the place in the thread.
//
// At its start address the page shows the thread of Commandr, the coordinator of the space `commandr` on this machine, and
// the inbox while there is none. The address stays. A message or a typed answer that the owner did not send yet holds the
// page at its terminal: it then only offers the terminal of a new Commandr.

import { Button, Notice } from "@earendil-works/elanor-react";
import { str } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	NotAvailable,
	plugin,
	slotOf,
	useHeld,
	useHost,
	useLinks,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useState } from "react";
import { chatStore, useChatStore } from "./chat-store.ts";
import styles from "./chat-view.module.css";
import { dropChat, isBlank, partsOf } from "./draft.ts";
import { Empty } from "./empty.tsx";
import { useOwner } from "./hold.ts";
import { InboxView } from "./inbox-view.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { type Agent, HcInbox } from "./own.ts";
import { PicksSlot, typedIn } from "./picks.ts";
import { hcChatPlugin } from "./plugin.ts";
import type { ChatRoute } from "./route.ts";
import { ThreadView } from "./thread-view.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/**
 * The address of the terminal that the start address shows, or `""`. Kept on this device: a page that is loaded again
 * finds the message that waits in the box of an earlier Commandr.
 */
const CommandrSlot = plugin(hcChatPlugin.name).pageSlot<string>("commandr", {
	initial: "",
	stored: { version: 1, schema: str() },
});

/** The page. */
export function ChatView({ focus, route }: AppProps<ChatRoute>) {
	const links = useLinks();
	const me = useMe();
	const owner = useOwner();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	return owner && me.kind === "person" ? <Views at={route.value} person={me.person} /> : <NotAvailable />;
}

function Views({ at, person }: { readonly at: ChatRoute; readonly person: string }) {
	const start = useStart(person);
	const { t } = useMessages(messages);
	const shown = at.kind === "home" ? start : at;
	const address = shown.kind === "thread" ? shown.address : null;
	return (
		<div className={`${look.look} ${styles.page}`} data-hc-chat={address === null ? "inbox" : "thread"}>
			{shown === start ? <StartLine person={person} start={start} /> : null}
			<div className={styles.views}>
				<InboxView open={address} />
				{address !== null ? (
					// A thread of its own for each address: nothing of one shows in another.
					<ThreadView address={address} key={address} />
				) : (
					<div className={styles.nothing}>
						<Empty title={t("choose")}>{t("chooseWhat")}</Empty>
					</div>
				)}
			</div>
		</div>
	);
}

/** What the start address shows. */
type Start =
	/** The inbox. `why`: what the list says of Commandr; `undefined` while there is no list. */
	| { readonly kind: "list"; readonly why: "noCommandr" | "twoCommandrs" | undefined }
	| {
			readonly kind: "thread";
			readonly address: string;
			/** Set when Commandr is not in this terminal any more, and a message or a typed answer holds the page here. */
			readonly left: Left | undefined;
	  };

type Left = {
	/** The terminal of the new Commandr, when there is exactly one. */
	readonly next: string | undefined;
	/** Whether the list still has the old terminal. */
	readonly listed: boolean;
};

/** Follows the list to the terminal that the start address shows. It decides with each list, never while the owner types. */
function useStart(person: string): Start {
	const held = useHeld(HcInbox, {}, ["inbox"]);
	const inbox = held.kind === "ready" && held.held.data.inbox.kind === "list" ? held.held.data.inbox : undefined;
	const host = useHost();
	const [address, setAddress] = usePageSlot(CommandrSlot);
	/** Whether a list decided since the page opened: the kept address can be an old one. */
	const [decided, setDecided] = useState(false);
	useLayoutEffect(() => {
		if (inbox === undefined) return;
		const found = commandrsOf(inbox.agents);
		setAddress((before) => {
			if (found.includes(before)) return before;
			if (before !== "") {
				const isTyped = typedIn(slotOf(host, PicksSlot, before).read()).length > 0;
				if (isTyped || !isBlank(chatStore(host, person, before).read())) return before;
			}
			return found.length === 1 ? found[0]! : "";
		});
		setDecided(true);
	}, [inbox, host, person, setAddress]);
	const found = inbox && commandrsOf(inbox.agents);
	if (!decided || address === "")
		return {
			kind: "list",
			why: !decided || found === undefined ? undefined : found.length > 1 ? "twoCommandrs" : "noCommandr",
		};
	// Without a list, after a lost link, nothing says that Commandr left.
	if (inbox === undefined || found === undefined || found.includes(address))
		return { kind: "thread", address, left: undefined };
	return {
		kind: "thread",
		address,
		left: {
			next: found.length === 1 ? found[0] : undefined,
			listed: inbox.agents.some((agent) => agent.address === address),
		},
	};
}

/** The terminals of Commandr: one, but none before its start and two for a moment of a handoff. */
function commandrsOf(agents: readonly Agent[]): readonly string[] {
	return agents
		.filter(({ role, space, machine }) => role === "coordinator" && space === "commandr" && machine === "")
		.map(({ address }) => address);
}

/** The line above the page at its start address: why it shows the list, or that Commandr left the terminal. */
function StartLine({ person, start }: { readonly person: string; readonly start: Start }) {
	const { t } = useMessages(messages);
	if (start.kind === "thread")
		return start.left === undefined ? null : <LeftNotice address={start.address} left={start.left} person={person} />;
	return start.why === undefined ? null : (
		<p className={styles.line} data-hc-start={start.why}>
			{t(start.why)}
		</p>
	);
}

/**
 * Shows what holds the page here, as the chat below can have no box or no question for it any more, and offers the new
 * Commandr. All of it stays with the old one: only the owner takes it along, or drops it.
 */
function LeftNotice({
	address,
	left,
	person,
}: {
	readonly address: string;
	readonly left: Left;
	readonly person: string;
}) {
	const { chat } = useChatStore(person, address);
	const [picks] = usePageSlot(PicksSlot, address);
	const [, setAddress] = usePageSlot(CommandrSlot);
	const host = useHost();
	const { t } = useMessages(messages);
	const { next, listed } = left;
	const { texts, pictures } = partsOf(chat);
	const words = [...texts, ...typedIn(picks)].join("\n\n");
	const drop = () => {
		dropChat(host, person, address);
		slotOf(host, PicksSlot, address).remove();
		setAddress(next ?? "");
	};
	return (
		<div className={styles.left} data-hc-start="left">
			<Notice.Root semantic="warning">
				<Notice.Icon />
				<Notice.Title>
					{t(listed ? "commandrLeft" : words === "" ? "commandrGonePicture" : "commandrGone")}
				</Notice.Title>
				<Notice.Actions>
					{next === undefined ? null : (
						<Button data-hc-next="" density="compact" onClick={() => setAddress(next)}>
							{t("openCommandr")}
						</Button>
					)}
					<Button data-hc-drop="" density="compact" hierarchy="tertiary" onClick={drop}>
						{t("drop")}
					</Button>
				</Notice.Actions>
			</Notice.Root>
			{words === "" ? null : (
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
				<pre tabIndex={0}>{words}</pre>
			)}
			{pictures === 0 ? null : <p data-hc-left-pictures={pictures}>{t("dropsPictures", pictures)}</p>}
		</div>
	);
}
