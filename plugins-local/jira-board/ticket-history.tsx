// A quiet timeline of a ticket's history entries, newest first, showing the first 15 entries first.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Change } from "./own.ts";
import styles from "./ticket.module.css";
import { formatRelativeTime } from "./ticket-fields.tsx";

const INITIAL_HISTORY = 15;

/** Renders the change history timeline for a ticket. */
export function TicketHistory({ history }: { readonly history: readonly Change[] }) {
	const { t } = useMessages(messages);
	const [showAll, setShowAll] = useState(false);
	if (history.length === 0) return <p className={styles.emptyText}>{t("ticketNoHistory")}</p>;
	const hidden = showAll ? 0 : Math.max(0, history.length - INITIAL_HISTORY);
	const visible = hidden > 0 ? history.slice(0, INITIAL_HISTORY) : history;
	return (
		<div className={styles.historyWrap}>
			<ol className={styles.historyList} data-ticket-history="">
				{visible.map((entry) => {
					const who = entry.by?.name ?? t("ticketHistoryUnknown");
					const { label, full } = formatRelativeTime(entry.at, t);
					return (
						<li className={styles.historyItem} key={entry.id}>
							<span aria-hidden="true" className={styles.historyDot} />
							<div className={styles.historyContent}>
								<div className={styles.historyHead}>
									<PersonMark label={who} person={entry.by} size="small" />
									<span className={styles.historyWho}>{who}</span>
									<time className={styles.time} dateTime={new Date(entry.at).toISOString()} title={full}>
										{label}
									</time>
								</div>
								<p className={styles.historyChange}>
									<ChangeText change={entry} />
								</p>
							</div>
						</li>
					);
				})}
			</ol>
			{hidden > 0 ? (
				<Button
					className={styles.showOlderButton}
					data-ticket-show-history=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => setShowAll(true)}
				>
					{t("ticketShowOlderHistory", hidden)}
				</Button>
			) : null}
		</div>
	);
}

function ChangeText({ change }: { readonly change: Change }) {
	const { t } = useMessages(messages);
	if (change.from === "" && change.to !== "") return t("ticketHistorySet", change.field, change.to);
	if (change.from !== "" && change.to === "") return t("ticketHistoryCleared", change.field, change.from);
	if (change.from !== "" && change.to !== "") return t("ticketHistoryChanged", change.field, change.from, change.to);
	return t("ticketHistoryUpdated", change.field);
}
