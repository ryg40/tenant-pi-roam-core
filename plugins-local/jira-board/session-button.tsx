// The button in the head of a ticket that starts its session, or opens the one that is there.

import { Button } from "@earendil-works/elanor-react";
import type { HeldTicket } from "./hold.ts";
import styles from "./ticket.module.css";

/** The session of a ticket as the head shows it. */
export type SessionPress = {
	readonly mark: "start" | "open";
	readonly words: string;
	readonly pending: boolean;
	readonly press: () => void;
};

/** What the actions in the head get of the ticket around them. */
export type HeadActionsProps = {
	readonly ticket: HeldTicket;
	readonly ticketKey: string;
	readonly session: SessionPress;
};

/** The button. */
export function SessionButton({ mark, words, pending, press }: SessionPress) {
	return (
		<Button
			className={styles.sessionButton}
			data-ticket-session={mark}
			hierarchy="primary"
			onClick={press}
			pending={pending}
		>
			{words}
		</Button>
	);
}
