// A press that writes to Jira, over the link to Pi. The page would keep a call without a link and send it after the
// reconnect; here nothing waits: without a link nothing is sent, and a call that is out when the link goes is lost.

import {
	type Context,
	isChordError,
	type MessagesOf,
	type Translator,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type Owned, useAction } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useMemo, useRef } from "react";
import { type HeldBoard, type HeldTicket, useOnline } from "./hold.ts";
import type { messages } from "./messages.ts";
import type { Edit, Outcome } from "./own.ts";

/** The words of the plugin. */
export type JiraT = Translator<"tenant.jira-board", MessagesOf<typeof messages>>;

/** What became of a press on its way over the link. */
export type Ended<T> =
	| { readonly kind: "done"; readonly value: T }
	/** The server refused the call. */
	| { readonly kind: "failed"; readonly error: string }
	/** There was no link: nothing was sent. */
	| { readonly kind: "offline" }
	/** The link went before the answer: nobody knows whether it was done. */
	| { readonly kind: "lost" };

/** The presses of a component on one object. */
export type Write = {
	/** Whether one is on its way. */
	readonly pending: boolean;
	/** Sends one, one time. */
	readonly send: <T>(call: (ctx: Context) => Promise<T>) => Promise<Ended<T>>;
};

/** The presses of a component on the object of `of`. */
export function useWrite(of: Owned): Write {
	const { overlap, pending } = useAction(of);
	const isOnline = useOnline();
	/** Aborts with the link; `null` while there is none. */
	const link = useRef<AbortController | null>(null);
	useLayoutEffect(() => {
		link.current?.abort();
		link.current = isOnline ? new AbortController() : null;
	}, [isOnline]);
	return useMemo(
		() => ({
			pending,
			send: async <T>(call: (ctx: Context) => Promise<T>): Promise<Ended<T>> => {
				const signal = link.current?.signal;
				if (signal === undefined) return { kind: "offline" };
				const ended = await overlap(async (ctx): Promise<Ended<T>> => {
					try {
						return { kind: "done", value: await call(withAbortSignal(signal, ctx)) };
					} catch (error) {
						// The call can fail before the page hears of the lost link.
						if (signal.aborted || isChordError(error, "unavailable")) return { kind: "lost" };
						throw error;
					}
				});
				return ended.kind === "done" ? ended.value : ended;
			},
		}),
		[overlap, pending],
	);
}

/** Whether nobody knows if Jira did it. */
export const isUnknown = (ended: Ended<Outcome>) =>
	ended.kind === "lost" || (ended.kind === "done" && ended.value.kind === "unknown");

/** Why Jira refused it, in words. */
export function refusedWords({ trouble, isNote }: Extract<Outcome, { kind: "refused" }>, t: JiraT): string {
	const words = t("trouble", trouble.why, trouble.detail);
	return isNote ? `${words} ${t("noteNotSent")}` : words;
}

/** Why Jira did not do it, or not all of it, in words; `undefined`: it did. */
export function whyNot(ended: Ended<Outcome>, t: JiraT): string | undefined {
	switch (ended.kind) {
		case "failed":
			return ended.error;
		case "offline":
			return t("writeOffline");
		case "lost":
			return t("writeLost");
		case "done":
			break;
	}
	const outcome = ended.value;
	switch (outcome.kind) {
		case "done":
			return undefined;
		case "changed":
			return t("ticketChanged");
		case "moved":
			return t("ticketMoved");
		case "unknown":
			return t("ticketUnknown");
		case "refused":
			return refusedWords(outcome, t);
		case "needs":
			return t("ticketNeedsFields", outcome.fields.join(", "));
		case "choose":
			return t("ticketChooseWay");
		case "unplaced":
			return t("noteUnplaced", outcome.trouble.why, outcome.trouble.detail);
		case "made":
			return t("newTicketMade", outcome.key, outcome.lacks, outcome.trouble);
		default:
			return outcome satisfies never;
	}
}

/**
 * The Jira of the board or of the open ticket that the page shows: each write names it, so that none goes to another
 * one. What is done in the panel of a ticket takes it from the ticket: that one can be older than the board.
 */
export function siteSeen(shown: HeldBoard | HeldTicket): string {
	const { now } = shown.data;
	switch (now.kind) {
		case "board":
			return now.board.project.site;
		case "ticket":
			return now.site;
		default:
			// Without a board or a ticket there is nothing to press.
			return "";
	}
}

/** Sends one edit of the ticket `key`, which `read` has as the page shows it. */
export const sendEdit = (write: Write, held: HeldBoard, read: HeldTicket, key: string, edit: Edit) =>
	write.send((ctx) => held.plain.edit({ site: siteSeen(read), key, edit }, ctx));
