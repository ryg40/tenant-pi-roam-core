// The last question and its answer, as parts that the page draws by itself: words, tickets out of the board, the way
// back to the view before, and the proposed changes. Nothing of an answer is a link or a picture.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./chat.module.css";
import { ChangesView } from "./chat-changes.tsx";
import type { Marked, PressOf } from "./chat-press.ts";
import { stepsOf, ticketOn } from "./chat-steps.ts";
import type { ChatView } from "./chat-view.ts";
import type { HeldChat } from "./hold.ts";
import { PersonMark, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Board } from "./own.ts";
import { type Answer, type ChangeState, TICKETS_MAX } from "./own-chat.ts";
import { useWrite } from "./use-write.ts";

/** How far a change is, and at which revision. */
type Standing = { readonly state: ChangeState; readonly revision: number };

const UNTOUCHED: Standing = { state: "open", revision: 0 };

/** One answer. It keeps by itself how far its changes are, so each question has one of its own (`key`). */
export function AnswerView({
	id,
	answer,
	chat,
	view,
	onOpen,
	onEnd,
	...around
}: Omit<PressOf, "stateAt" | "mark"> & {
	/** The question. */
	readonly id: string;
	readonly answer: Answer;
	readonly chat: HeldChat;
	readonly view: ChatView;
	readonly onOpen: (key: string) => void;
	readonly onEnd: () => void;
}) {
	const { t } = useMessages(messages);
	const write = useWrite(chat);
	/** What this page did, which it knows before the server says it. It counts until the server has a newer revision. */
	const [own, setOwn] = useState<ReadonlyMap<number, Standing>>(() => new Map());
	const { parts, dropped, seen } = answer;
	const standingAt = (at: number): Standing => {
		const part = parts[at];
		const kept = part?.kind === "change" ? part : UNTOUCHED;
		const mine = own.get(at);
		return mine !== undefined && mine.revision >= kept.revision ? mine : kept;
	};
	const mark = async (at: number, state: ChangeState, over?: number): Promise<Marked> => {
		const before = standingAt(at);
		const revision = over ?? before.revision;
		const stand = (next: Standing) => setOwn((now) => new Map(now).set(at, next));
		stand({ state, revision });
		const ended = await write.send((ctx) => chat.plain.mark({ id, part: at, state, revision }, ctx));
		if (ended.kind === "done" && ended.value) {
			stand({ state, revision: revision + 1 });
			return { kind: "kept", revision: revision + 1 };
		}
		// Without the mark nothing goes to Jira and nothing is skipped, so it is as far as it was: one with a lost answer
		// stays not known.
		if (state === "sent" || state === "skipped") stand(before);
		if (ended.kind === "done") return { kind: "not-kept", why: undefined };
		return { kind: "not-kept", why: ended.kind === "failed" ? ended.error : t("writeOffline") };
	};
	const steps = stepsOf(parts);
	return (
		<>
			{parts.map((part, index) => {
				switch (part.kind) {
					case "text":
						return (
							// biome-ignore lint/suspicious/noArrayIndexKey: the parts of an answer never change their place.
							<p className={styles.words} key={index}>
								{part.text}
							</p>
						);
					case "tickets":
						// biome-ignore lint/suspicious/noArrayIndexKey: the parts of an answer never change their place.
						return <TicketList board={around.board} key={index} keys={part.keys} onOpen={onOpen} />;
					case "view":
					case "change":
						return null;
					default:
						return part satisfies never;
				}
			})}
			{view.isThere ? (
				<Button
					className={styles.back}
					data-jb-view={view.isOn ? "back" : "show"}
					hierarchy="secondary"
					onClick={view.turn}
				>
					{t(view.isOn ? "chatBack" : "chatShowView")}
				</Button>
			) : null}
			{steps.length === 0 ? null : (
				<ChangesView
					{...around}
					chat={id}
					mark={mark}
					onEnd={onEnd}
					onOpen={onOpen}
					stateAt={(at) => standingAt(at).state}
					steps={steps}
				/>
			)}
			{dropped === 0 ? null : <p className={styles.quiet}>{t("chatDropped", dropped)}</p>}
			{seen === null ? null : (
				<p className={styles.quiet} data-jb-chat-seen="">
					{t("chatSeen", seen.some, seen.all, TICKETS_MAX)}
				</p>
			)}
		</>
	);
}

/** Tickets as the board has them now. */
function TicketList({
	board,
	keys,
	onOpen,
}: {
	readonly board: Board;
	readonly keys: readonly string[];
	readonly onOpen: (key: string) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<ul className={styles.tickets}>
			{[...new Set(keys)].map((key) => {
				const ticket = ticketOn(board, key);
				if (ticket === undefined) {
					return (
						<li className={styles.gone} key={key}>
							{`${key} ${t("chatGoneTicket")}`}
						</li>
					);
				}
				const column = board.columns.find(({ id }) => id === ticket.column);
				return (
					<li key={key}>
						<button
							className={styles.ticket}
							data-jb-chat-ticket={key}
							onClick={() => onOpen(key)}
							title={t("chatOpenTicket", key)}
							type="button"
						>
							<TypeMarked type={ticket.type} />
							<span className={styles.key}>{key}</span>
							<span className={styles.title}>{ticket.summary}</span>
							<span className={styles.value} data-stage={column?.stage}>
								{column?.name ?? ""}
							</span>
							<PersonMark label={ticket.assignee?.name ?? t("unassigned")} person={ticket.assignee} />
						</button>
					</li>
				);
			})}
		</ul>
	);
}
