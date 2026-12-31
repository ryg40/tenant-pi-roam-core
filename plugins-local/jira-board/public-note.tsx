// What a page says when a comment has other readers than it was meant for: an internal note that the customer reads,
// which only a person can take back in Jira, or a reply that did not go out as one.

import { Link } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { safeHref } from "./blocks-view.tsx";
import { messages } from "./messages.ts";
import type { Outcome } from "./own.ts";
import type { PutOutcome } from "./own-first-prompt.ts";
import styles from "./public-note.module.css";
import type { Ended } from "./use-write.ts";

/** Whether a press ended with an internal note that the customer reads. */
export const isPublicNote = (ended: Ended<Outcome | PutOutcome> | undefined): boolean =>
	ended?.kind === "done" && ended.value.kind === "done" && ended.value.isPublic === true;

type NoteProps = { readonly site: string; readonly ticketKey: string };

/** The warning that the customer reads an internal note, with the way to the ticket `ticketKey` in the Jira at `site`. */
export function PublicNote(props: NoteProps) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.warning} data-jb-public-note={props.ticketKey} role="alert">
			<p>{t("publicNote", props.ticketKey)}</p>
			<TicketLink {...props} />
		</div>
	);
}

/** The warning that a comment did not go out as the reply to the customer that it was meant to be. */
export function ReplyNotSeen(props: NoteProps) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.warning} data-jb-reply-not-seen={props.ticketKey} role="alert">
			<p>{t("replyNotSeen", props.ticketKey)}</p>
			<TicketLink {...props} />
		</div>
	);
}

function TicketLink({ site, ticketKey }: NoteProps) {
	const { t } = useMessages(messages);
	const href = safeHref(`${site}/browse/${ticketKey}`);
	if (href === undefined) return null;
	return (
		<Link href={href} rel="noreferrer" target="_blank">
			{t("publicNoteOpen", ticketKey)}
		</Link>
	);
}
