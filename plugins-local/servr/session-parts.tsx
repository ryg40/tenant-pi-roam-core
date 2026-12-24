// What a Compare and a Feedback session share: sending one answer and telling what came of it, the line that says what
// the agent did with it, and the words of an agent and of the owner.

import { Button, CopyButton, TextArea } from "@earendil-works/elanor-react";
import { ConfirmPopover, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { HeldSession } from "./content.tsx";
import { messages } from "./messages.ts";
import { Warning } from "./states.tsx";
import type { ReadState } from "./travelr-own.ts";
import styles from "./walkr.module.css";
import { type Act, type Outcome, type Session, WORDS_MAX } from "./walkr-own.ts";

/** Sends the owner's answers of a session, one at a time. */
export type Sender = {
	/**
	 * Whether an answer can go out: the page has what Walkr holds now, no answer is on its way, and the session was read
	 * again after the last one.
	 */
	readonly ready: boolean;
	readonly pending: boolean;
	readonly error: string | undefined;
	/** What came of the last one. */
	readonly told: Outcome | undefined;
	/** Whether the session was read again after the last answer ended. */
	readonly settled: boolean;
	/** Whether a read after the last answer was good: from then on the page shows what Walkr holds of it. */
	readonly shown: boolean;
	/** Sends `act`, one time. `saved` runs when Walkr holds it, and not when it holds another answer. */
	readonly send: (act: Act, saved?: () => void) => void;
};

/** The sender of `held`. `fresh`: what the page shows is what Walkr holds now. */
export function useSender(held: HeldSession, fresh: boolean): Sender {
	const action = useAction(held);
	const [told, setTold] = useState<Outcome>();
	const { read } = held.data;
	const latest = useRef(read);
	useEffect(() => {
		latest.current = read;
	}, [read]);
	// The read that the page had when the last answer ended: the server reads again after each one.
	const [before, setBefore] = useState<ReadState>();
	const settled = read !== before;
	const ready = fresh && !action.pending && settled;
	// Stays when a later read fails.
	const [shown, setShown] = useState(false);
	useEffect(() => {
		if (ready) setShown(true);
	}, [ready]);
	return {
		ready,
		pending: action.pending,
		error: action.error,
		told,
		settled,
		shown,
		send: (act, saved) =>
			void action.run(async (ctx) => {
				setTold(undefined);
				setShown(false);
				try {
					const outcome = await held.plain.act(act, ctx);
					setTold(outcome);
					if (outcome === "saved") saved?.();
				} finally {
					setBefore(latest.current);
				}
			}),
	};
}

/** What came of the last answer, unless it is there as it was sent or the page shows by now what Walkr holds. */
export function Told({ sender }: { readonly sender: Sender }) {
	const { t } = useMessages(messages);
	const { told, error, settled, shown } = sender;
	const isOver = told === "saved" || (told === "unknown" && shown);
	return (
		<>
			<ErrorLine text={error} />
			{told === undefined || isOver ? null : <Warning>{t("told", told)}</Warning>}
			{told === "saved" && !settled ? <p className={styles.label}>{t("savedReading")}</p> : null}
		</>
	);
}

/** Whether the agent read the last answer, in Walkr's words. */
export function AgentLine({ session, answered }: { readonly session: Session; readonly answered: boolean }) {
	const { t } = useMessages(messages);
	if (!answered) return null;
	const { received, outcome } = session;
	return (
		<div className={styles.agent} data-walkr-agent={received === null ? "waiting" : "received"}>
			<p>{received === null ? t("agentWaiting") : t("agentReceived", received)}</p>
			{outcome === null ? null : (
				<p className={styles.words}>
					<span className={styles.label}>{t("agentOutcome")}</span> {outcome}
				</p>
			)}
		</div>
	);
}

/** A text of the owner: a comment or a note. */
export function Words({
	label,
	value,
	onChange,
	name,
}: {
	readonly label: string;
	readonly value: string;
	readonly onChange: (text: string) => void;
	/** The name for a test. */
	readonly name: string;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the text area in it is the control.
		<label className={styles.field}>
			<span className={styles.label}>{label}</span>
			<TextArea data-walkr-words={name} maxLength={WORDS_MAX} onValueChange={onChange} rows={2} value={value} />
		</label>
	);
}

/** Words of the owner that Walkr does not hold, to copy or to delete; nothing without any. */
export function Unsent({
	words,
	onDrop,
}: {
	readonly words: readonly { readonly label: string; readonly text: string }[];
	readonly onDrop: () => void;
}) {
	const { t } = useMessages(messages);
	if (words.length === 0) return null;
	return (
		<div className={styles.unsent} data-walkr-unsent="">
			<Warning>{t("unsent")}</Warning>
			{words.map(({ label, text }) => (
				<div className={styles.line} key={`${label} ${text}`}>
					<p className={styles.said}>
						<span className={styles.label}>{label}</span> {text}
					</p>
					<CopyButton aria-label={t("copy", label)} copiedLabel={t("copied")} value={text} />
				</div>
			))}
			<div>
				<ConfirmPopover
					act={t("drop")}
					onConfirm={async () => onDrop()}
					text={t("unsent")}
					title={t("dropAsk")}
					trigger={
						<Button data-walkr-drop="" hierarchy="tertiary">
							{t("drop")}
						</Button>
					}
				/>
			</div>
		</div>
	);
}

/** A part of a session that is closed at first. What is in it mounts when it opens, so a page in it loads only then. */
export function Fold({
	summary,
	round,
	children,
}: {
	readonly summary: string;
	/** The round that it shows, for a test. */
	readonly round?: number;
	readonly children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	return (
		<details
			className={styles.fold}
			data-walkr-round={round}
			onToggle={({ currentTarget }) => setOpen(currentTarget.open)}
		>
			<summary>{summary}</summary>
			{open ? children : null}
		</details>
	);
}

/** The head of a session: what the agent asks, and what was cleared up before. */
export function Brief({ session }: { readonly session: Session }) {
	const { t } = useMessages(messages);
	const { brief, clarifications } = session;
	return (
		<>
			<p className={styles.brief}>{brief}</p>
			{clarifications.length === 0 ? null : (
				<details className={styles.fold}>
					<summary>{t("clarifications", clarifications.length)}</summary>
					<dl className={styles.asked}>
						{clarifications.map(({ question, answer }, at) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the questions of a session never change
							<div key={at}>
								<dt>{question}</dt>
								<dd>{answer}</dd>
							</div>
						))}
					</dl>
				</details>
			)}
		</>
	);
}
