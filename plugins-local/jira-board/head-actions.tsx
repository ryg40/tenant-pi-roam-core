// The actions in the head of a ticket: its session.

import { type HeadActionsProps, SessionButton } from "./session-button.tsx";

/** The actions. */
export function HeadActions({ session }: HeadActionsProps) {
	return <SessionButton {...session} />;
}
