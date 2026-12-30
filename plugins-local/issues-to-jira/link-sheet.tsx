// The sheet of the pair of an issue: its ticket, the way to take it off, and the two places where it can be written too.

import { Button } from "@earendil-works/elanor-react";
import { ConfirmPopover, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { ticketLine } from "./check.ts";
import type { Ticket } from "./contract.ts";
import { Frame } from "./frame.tsx";
import type { HeldDesk } from "./hold.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";
import type { Link } from "./own.ts";
import { TicketCardView } from "./ticket-card.tsx";

/** The sheet for the issue of `link`. */
export function LinkSheet({
	held,
	link,
	onClose,
}: {
	readonly held: HeldDesk;
	readonly link: Link;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { jira } = held.data.setup;
	return (
		<Frame data="link" onClose={onClose} title={t("linkTitle", link.number)}>
			<div className={styles.sheet} data-jira-link-sheet={link.number}>
				<p className={styles.quiet}>{link.title}</p>
				<Linked held={held} link={link} site={jira.kind === "ready" ? jira.site : null} />
			</div>
		</Frame>
	);
}

/** The ticket of the issue, the way to take it off, and the two places where the pair can be written too. */
function Linked({
	held,
	link,
	site,
}: {
	readonly held: HeldDesk;
	readonly link: Link;
	/** `null`: Jira can't be used now. */
	readonly site: string | null;
}) {
	const { t } = useMessages(messages);
	const { issue, ticket, url, summary, by, at, made, title, number } = link;
	const card: Ticket = { key: ticket, url, type: "", summary, status: "", parts: [] };
	return (
		<>
			<TicketCardView ticket={card} />
			<div className={styles.bar}>
				<span className={`${styles.quiet} ${styles.grow}`}>
					{made ? t("madeBy", by, at) : t("linkedBy", by, at)}
				</span>
				<ConfirmPopover
					act={t("unlink")}
					data={{ "data-jira-unlink-ask": "" }}
					onConfirm={async (ctx) => void (await held.plain.unlink({ issue, ticket }, ctx))}
					text={t("unlinkAsk", ticket)}
					title={t("unlink")}
					trigger={
						<Button data-jira-unlink="" hierarchy="secondary">
							{t("unlink")}
						</Button>
					}
				/>
			</div>
			<section className={styles.tell}>
				<strong className={styles.sheetHeading}>{t("tellTitle")}</strong>
				<p className={styles.quiet}>{t("tellWhat")}</p>
				{site === null ? null : (
					<Tell
						held={held}
						link={link}
						preview={`${title}\n${issue}`}
						site={site}
						title={t("tellJira", ticket)}
						where="jira"
					/>
				)}
				<Tell
					held={held}
					link={link}
					preview={ticketLine(link)}
					site={site ?? ""}
					title={t("tellTracker", number)}
					where="tracker"
				/>
			</section>
		</>
	);
}

/** One place for the pair, with the exact words that go there. */
function Tell({
	held,
	link: { issue, ticket },
	site,
	where,
	title,
	preview,
}: {
	readonly held: HeldDesk;
	readonly link: Link;
	readonly site: string;
	readonly where: "jira" | "tracker";
	readonly title: string;
	readonly preview: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [done, setDone] = useState(false);
	const write = async () => {
		const { kind } = await action.run((ctx) => held.plain.tell({ site, issue, ticket, where }, ctx));
		if (kind === "done") setDone(true);
	};
	return (
		<div data-jira-tell={where}>
			<div className={styles.bar}>
				<div className={styles.grow}>
					{title}
					<pre className={styles.preview}>{preview}</pre>
				</div>
				<Button disabled={action.pending || done} hierarchy="secondary" onClick={() => void write()}>
					{done ? t("written") : t("write")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</div>
	);
}
