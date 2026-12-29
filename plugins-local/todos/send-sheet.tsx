// The sheet that takes a to-do to an agent of hc: a choice of the agent. The text goes into the box of its chat, and the
// person reads and sends it there: `tenant.hc-chat` has the checks of a send, and this plugin sends nothing.

import { EmptyState } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	NotAvailable,
	navigate,
	SheetFrame,
	slotOf,
	useHeld,
	useHost,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { type Agent, chatPath, HcInbox, OfferSlot } from "./hc-chat.ts";
import { useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./todos.module.css";

const INBOX = ["inbox"] as const;

/** The sheet for the to-do `text`. */
export function SendSheet({ text, onClose }: { readonly text: string; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<SheetFrame onClose={onClose} title={t("send")}>
			<div className={styles.sheet} data-tenant-page="" data-todos-sheet="send">
				<p className={styles.what}>{text}</p>
				<p className={styles.quiet}>{t("sendWhat")}</p>
				<Agents text={text} />
			</div>
		</SheetFrame>
	);
}

function Agents({ text }: { readonly text: string }) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const hold = useHeld(HcInbox, {}, INBOX);
	if (!online) return <Nothing title={t("offline")} />;
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed")
		return (
			<>
				<Nothing title={t("sendNoPlugin")} />
				<ErrorLine text={hold.error} />
			</>
		);
	if (hold.kind === "loading") return <Waiting />;
	const { inbox } = hold.held.data;
	if (inbox.kind === "reading") return <Nothing title={t("sendReading")} />;
	// An old list can give the address of another agent.
	if (inbox.kind === "failed" || inbox.problem !== null) return <Nothing title={t("sendNoList")} />;
	if (inbox.agents.length === 0) return <Nothing title={t("sendNoAgents")} />;
	return (
		<ul className={styles.rows} data-tenant-list="">
			{inbox.agents.map((agent) => (
				<li key={agent.address}>
					<AgentChoice agent={agent} text={text} />
				</li>
			))}
		</ul>
	);
}

/** How long the list may take to come before the sheet names what can be missing. */
const LATE_MS = 5_000;

/** Pi waits for a plugin that is not there, without an end and without an error. */
function Waiting() {
	const { t } = useMessages(messages);
	const [late, setLate] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setLate(true), LATE_MS);
		return () => clearTimeout(timer);
	}, []);
	return <Nothing title={t(late ? "sendNoPlugin" : "sendReading")} />;
}

function Nothing({ title }: { readonly title: string }) {
	return (
		<EmptyState.Root data-tenant-empty="" data-todos-no-agents="">
			<EmptyState.Body>
				<EmptyState.Title level={2}>{title}</EmptyState.Title>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/** Opens the chat of `agent` with `text` for its box. No link: the text waits in this page, not in a new one. */
function AgentChoice({ agent, text }: { readonly agent: Agent; readonly text: string }) {
	const { t } = useMessages(messages);
	const offers = slotOf(useHost(), OfferSlot, agent.address);
	const facts = [agent.space, agent.role, agent.program, agent.machine, agent.address].filter((fact) => fact !== "");
	return (
		<button
			className={styles.pick}
			data-todos-agent={agent.address}
			onClick={() => {
				offers.set((before) => [...before, text]);
				navigate(chatPath(agent.address));
			}}
			type="button"
		>
			<span>{agent.name || agent.address}</span>
			<span className={styles.quiet}>{facts.join(" · ")}</span>
			{agent.state === "blocked" ? <span className={styles.quiet}>{t("sendBlocked")}</span> : null}
			{agent.title === "" ? null : <span className={styles.quiet}>{agent.title}</span>}
		</button>
	);
}
