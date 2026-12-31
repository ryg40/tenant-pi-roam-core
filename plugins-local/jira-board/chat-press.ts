// What a press on a proposed change does. It sends one ticket over the same calls as a change by hand, with the old
// values that the person sees. When Jira has another old value by now it sends nothing and asks once more.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import type { MoveRequest } from "./carry.ts";
import { overNow, type TicketChange } from "./changes.ts";
import { changedOf, hasMove, isOver, type Line, type StateAt, type Step, ticketOn } from "./chat-steps.ts";
import type { HeldBoard } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Board, Outcome, Ticket, Transition } from "./own.ts";
import type { ChangeState } from "./own-chat.ts";
import { isPublicNote } from "./public-note.tsx";
import { type Ended, isUnknown, siteSeen, useWrite, whyNot } from "./use-write.ts";

/** What became of a mark. `revision`: the one that the change has now. */
export type Marked =
	| { readonly kind: "kept"; readonly revision: number }
	/** `why`: `undefined` when another page was first, whose state shows then. */
	| { readonly kind: "not-kept"; readonly why: string | undefined };

/** What a press needs of the chat and the board around it. */
export type PressOf = {
	readonly board: Board;
	readonly held: HeldBoard;
	readonly stateAt: StateAt;
	/** Keeps how far a change is, over `revision`; without one over that of the page. */
	readonly mark: (at: number, state: ChangeState, revision?: number) => Promise<Marked>;
	readonly sendMove: (move: MoveRequest) => Promise<Ended<Outcome>>;
	/** Takes the choice of a way off the card. */
	readonly closeChoose: (key: string) => void;
};

/** What the last press left to say, about the ticket `key`. */
export type Note = {
	readonly key: string;
	readonly isBad: boolean;
	readonly text: string;
	/** The Jira where the comment is, when it was an internal note that the customer reads. */
	readonly publicAt?: string;
};

/** The ways into the column that Jira offered for the ticket `key`. */
type Ways = { readonly key: string; readonly ways: readonly Transition[] };

type TicketStep = Extract<Step, { kind: "ticket" }>;

/** The presses on the steps of one answer. */
export function usePresses({ board, held, stateAt, mark, sendMove, closeChoose }: PressOf) {
	const { t } = useMessages(messages);
	const write = useWrite(held);
	const [isSending, setSending] = useState(false);
	/** Set at once: the second of two quick presses comes before the page is drawn again. */
	const sending = useRef(false);
	/** The tickets that changed in Jira, and the person was asked again with the values of now. */
	const [asked, setAsked] = useState<ReadonlySet<string>>(() => new Set());
	const [note, setNote] = useState<Note>();
	const [ways, setWays] = useState<Ways>();
	const askAgain = (key: string) => setAsked((now) => new Set(now).add(key));
	const sayWhy = (key: string, marked: Marked) => {
		if (marked.kind === "not-kept" && marked.why !== undefined) setNote({ key, isBad: true, text: marked.why });
	};

	const send = (change: TicketChange, way: string | null): Promise<Ended<Outcome>> => {
		const { key } = change;
		const site = siteSeen(held);
		switch (change.kind) {
			case "move":
				return sendMove({ key, column: change.column, seen: change.seen, way, beside: null });
			case "edit":
				return write.send((ctx) => held.plain.edit({ site, key, edit: change.edit }, ctx));
			case "comment":
				return write.send((ctx) => held.plain.comment({ site, key, text: change.text }, ctx));
		}
	};

	/** Sends one value; whether the next one may go. */
	const sendLine = async ({ at, change }: Line, ticket: Ticket, way: string | null): Promise<boolean> => {
		const { key } = ticket;
		const before = stateAt(at);
		// First of all: a page that closes now finds it as one that can be in Jira, and no other page sends it too.
		const claim = await mark(at, "sent");
		if (claim.kind === "not-kept") {
			sayWhy(key, claim);
			return false;
		}
		const ended = await send(overNow(ticket, change), way);
		if (isUnknown(ended)) return false;
		const outcome = ended.kind === "done" ? ended.value.kind : undefined;
		// The ways stand in the chat only: a press on the card would send the move without a mark.
		if (outcome === "choose") closeChoose(key);
		if (outcome === "done" || outcome === "unplaced") {
			await mark(at, "done", claim.revision);
			if (outcome === "unplaced") setNote({ key, isBad: false, text: whyNot(ended, t) ?? "" });
			if (isPublicNote(ended)) setNote({ key, isBad: true, text: "", publicAt: siteSeen(held) });
			return true;
		}
		// With one of these two Jira was read and does not have it. Any other refusal says nothing of a try before.
		await mark(at, outcome === "changed" || outcome === "choose" ? "open" : before, claim.revision);
		if (ended.kind === "done" && ended.value.kind === "choose") setWays({ key, ways: ended.value.ways });
		else setNote({ key, isBad: outcome !== "changed", text: whyNot(ended, t) ?? "" });
		if (outcome === "changed") askAgain(key);
		return false;
	};

	return {
		isSending,
		note,
		ways,
		/** Whether the person sees the values that `key` has now, not those of the answer. */
		isAsked: (key: string) => asked.has(key),
		/** Sends what is not over in `step`, by `way` when Jira asked for one. */
		press: async ({ key, lines }: TicketStep, way: string | null = null): Promise<void> => {
			const ticket = ticketOn(board, key);
			if (sending.current || ticket === undefined) return;
			// The move was finished elsewhere: this press was about it, not about the lines that are left.
			if (way !== null && !hasMove(lines, ticket, stateAt)) return;
			setNote(undefined);
			if (!asked.has(key) && changedOf(board, ticket, lines, stateAt).length > 0) return askAgain(key);
			sending.current = true;
			setSending(true);
			setWays(undefined);
			try {
				for (const line of lines) if (!isOver(line, ticket, stateAt) && !(await sendLine(line, ticket, way))) break;
			} finally {
				sending.current = false;
				setSending(false);
			}
		},
		skip: (step: Step): void => {
			if (sending.current) return;
			setNote(undefined);
			setWays(undefined);
			const skip = async (at: number, key: string) => sayWhy(key, await mark(at, "skipped"));
			if (step.kind === "new") return void skip(step.at, t("stepNew"));
			const ticket = ticketOn(board, step.key);
			for (const line of step.lines) if (!isOver(line, ticket, stateAt)) void skip(line.at, step.key);
		},
		say: setNote,
	};
}
