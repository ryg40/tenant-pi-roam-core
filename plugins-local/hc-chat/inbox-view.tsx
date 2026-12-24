// The inbox: the agents by space. The list is read from time to time, so it says from when it is.

import { Heading, Notice } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	NotAvailable,
	useAction,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef } from "react";
import { Empty } from "./empty.tsx";
import { useOnline } from "./hold.ts";
import styles from "./inbox-view.module.css";
import { Mark } from "./mark.tsx";
import { messages } from "./messages.ts";
import { type Agent, HcInbox, HcTimes } from "./own.ts";
import { chatPath } from "./route.ts";
import { problemText, stateText } from "./words.ts";

type HeldInbox = Held<typeof HcInbox, readonly ["inbox"]>;

/** The inbox; `open` is the address of the thread beside it. */
export function InboxView({ open }: { readonly open: string | null }) {
	const { t } = useMessages(messages);
	const held = useHeld(HcInbox, {}, ["inbox"]);
	return (
		<nav aria-label={t("inbox")} className={styles.inbox} data-hc-inbox="">
			{held.kind === "ready" ? <InboxShown held={held.held} open={open} /> : null}
			{held.kind === "failed" ? <ErrorLine text={held.error} /> : null}
			{held.kind === "unavailable" ? <NotAvailable /> : null}
		</nav>
	);
}

function InboxShown({ held, open }: { readonly held: HeldInbox; readonly open: string | null }) {
	const online = useOnline();
	const { inbox } = held.data;
	useFresh(held, open);
	const clock = useHeld(HcTimes, {}, ["times"]);
	const times = new Map(clock.kind === "ready" ? clock.held.data.times.map(({ address, at }) => [address, at]) : []);
	const { t } = useMessages(messages);
	switch (inbox.kind) {
		case "reading":
			return <Empty title={online ? t("reading") : t("pageOffline")} />;
		case "failed":
			return <Empty title={t("noList")}>{problemText(inbox.problem, t)}</Empty>;
		case "list": {
			const old = !online || inbox.problem !== null;
			return (
				<>
					<header className={styles.head}>
						<Heading className={styles.listName} level={1} size={6}>
							{t("inbox")}
						</Heading>
						{old ? null : <span className={styles.time}>{t("listOf", inbox.at)}</span>}
					</header>
					{old ? (
						<Notice.Root data-hc-old="" semantic="warning">
							<Notice.Icon />
							<Notice.Title>
								{t("listOld", inbox.at)} {online ? "" : t("offline")}
								{inbox.problem === null ? "" : problemText(inbox.problem, t)}
							</Notice.Title>
						</Notice.Root>
					) : null}
					{inbox.agents.length === 0 ? <Empty title={t("none")}>{t("noneWhat")}</Empty> : null}
					{spacesOf(inbox.agents).map(([space, agents]) => (
						<section className={styles.space} data-old={old ? "" : undefined} key={space}>
							<Heading className={styles.spaceName} level={2} size={6}>
								{space || t("noSpace")}
							</Heading>
							<ul className={styles.agents}>
								{agents.map((agent) => (
									<AgentRow
										agent={agent}
										changed={times.get(agent.address)}
										key={agent.address}
										listAt={inbox.at}
										open={agent.address === open}
									/>
								))}
							</ul>
						</section>
					))}
				</>
			);
		}
	}
}

/**
 * Has the list read when the page opens, also beside another page that shows it, when the owner comes back to its window,
 * and when the thread beside it closes: in a narrow box the inbox was hidden until then, but stayed mounted.
 */
function useFresh(held: HeldInbox, open: string | null): void {
	const action = useAction(held);
	const again = useEffectEvent(() => {
		if (!document.hidden) void action.overlap((ctx) => held.plain.again(ctx));
	});
	useEffect(() => {
		const asked = () => again();
		asked();
		window.addEventListener("focus", asked);
		document.addEventListener("visibilitychange", asked);
		return () => {
			window.removeEventListener("focus", asked);
			document.removeEventListener("visibilitychange", asked);
		};
	}, []);
	const before = useRef(open);
	useEffect(() => {
		if (open === null && before.current !== null) again();
		before.current = open;
	}, [open]);
}

/** The agents by space, in the order of the list. */
function spacesOf(agents: readonly Agent[]): [string, Agent[]][] {
	return [...Map.groupBy(agents, ({ space }) => space)];
}

function AgentRow({
	agent,
	open,
	changed,
	listAt,
}: {
	readonly agent: Agent;
	readonly open: boolean;
	/** When its chat changed last, if the bridge knows it. */
	readonly changed: number | undefined;
	/** When the list was read. */
	readonly listAt: number;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const name = agent.name || agent.address;
	const facts = [agent.title === "" ? "" : name, agent.role, agent.program, agent.machine].filter(
		(fact) => fact !== "",
	);
	return (
		<li>
			<a
				aria-current={open ? "page" : undefined}
				className={styles.agent}
				data-hc-agent={agent.address}
				data-state={agent.state}
				href={linkHref(chatPath(agent.address))}
			>
				<Mark state={agent.state} />
				<span className={styles.title}>{agent.title || name}</span>
				{changed === undefined ? null : (
					<time className={styles.changed} dateTime={new Date(changed).toISOString()}>
						{t("ago", listAt - changed)}
					</time>
				)}
				<span className={styles.facts}>
					<span className={styles.state}>{stateText(agent.state, agent.waitsFor, t)}</span>
					{facts.map((fact) => ` · ${fact}`).join("")}
				</span>
			</a>
		</li>
	);
}
