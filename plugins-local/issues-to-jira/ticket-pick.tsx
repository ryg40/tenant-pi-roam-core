// The search for a ticket that is there already: tickets with words of the title, until something is typed.

import { Button } from "@earendil-works/elanor-react";
import { SearchField, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type HeldDesk, useReading, useSettled, useTold } from "./hold.ts";
import styles from "./jira.module.css";
import type { FoundTicket } from "./jira-board.ts";
import { messages } from "./messages.ts";
import { TicketCardView } from "./ticket-card.tsx";

/** The search. It chooses nothing by itself: only a press calls `onPick`. */
export function TicketPick({
	held,
	title,
	onPick,
}: {
	readonly held: HeldDesk;
	readonly title: string;
	readonly onPick: (ticket: FoundTicket) => void;
}) {
	const { t } = useMessages(messages);
	const [text, setText] = useState("");
	const asked = useSettled(text.trim());
	const { last, error } = useReading(`${title}\n${asked}`, (_fresh, ctx) =>
		asked === ""
			? held.plain.likely({ title: title.slice(0, 1000) }, ctx)
			: held.plain.search({ text: asked.slice(0, 500) }, ctx),
	);
	const found = last?.value;
	// More words are the same search, and "Perhaps the same" was read by the page itself.
	useTold(held, "search", asked !== "" && found !== undefined);
	return (
		<section aria-label={t("likely")} className={styles.tell} data-jira-pick="">
			<strong className={styles.sheetHeading}>{asked === "" ? t("likely") : t("found")}</strong>
			<SearchField
				autoFocus={false}
				clearLabel={t("clear")}
				data={{ "data-jira-search": "" }}
				onChange={setText}
				placeholder={t("search")}
				value={text}
			/>
			{found === undefined || error !== undefined ? (
				<p className={styles.quiet}>{error ?? t("reading")}</p>
			) : found.length === 0 ? (
				<p className={styles.quiet}>{asked === "" ? t("noLikely") : t("notFound")}</p>
			) : (
				<ul className={styles.found}>
					{found.map((ticket) => (
						<li data-jira-candidate={ticket.key} key={ticket.key}>
							<Found ticket={ticket} />
							<Button hierarchy="secondary" onClick={() => onPick(ticket)}>
								{t("take", ticket.key)}
							</Button>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

/** A ticket of Jira as a card. */
export function Found({ ticket: { key, href, type, title, status, priority } }: { readonly ticket: FoundTicket }) {
	const { t } = useMessages(messages);
	const parts =
		priority === "" ? [] : [{ id: "priority", kind: "priority" as const, label: t("priority"), values: [priority] }];
	return <TicketCardView ticket={{ key, url: href, type: type.name, summary: title, status: status.name, parts }} />;
}
