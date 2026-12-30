// The steps after a ticket is there: what became of each, the fields that a move asks for, and the press that does them.

import { Button } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { entryOf, wrongOf } from "./check.ts";
import { FieldControl } from "./field-control.tsx";
import { type Entered, type HeldDesk, useOnline } from "./hold.ts";
import styles from "./jira.module.css";
import type { FieldEntry, JiraField } from "./jira-board.ts";
import { messages } from "./messages.ts";
import type { Link, Note, Step, Steps, Why } from "./own.ts";

/** What keeps the next ticket from going out: whatever it is, it would meet the next one too. */
export const isStop = (why: Why) =>
	why === "lost" ||
	why === "sign-in" ||
	why === "busy" ||
	why === "server" ||
	why === "not-sent" ||
	why === "no-key" ||
	why === "no-work";

/** Whether a step waits for something. */
export const isLeft = ({ kind }: Step) => kind === "stands" || kind === "needs" || kind === "failed";

/** The steps that wait for something, for a press that does only these. */
export const leftOf = ({ move, link, comment }: Steps) => ({
	move: isLeft(move),
	link: isLeft(link),
	comment: isLeft(comment),
});

/** The steps after another press: those that ran take the place of what they were. */
export const joinedSteps = (before: Steps, next: Steps): Steps => ({
	move: next.move.kind === "off" ? before.move : next.move,
	link: next.link.kind === "off" ? before.link : next.link,
	comment: next.comment.kind === "off" ? before.comment : next.comment,
});

/** The key of the project of `ticket`. */
export const projectOf = (ticket: string) => ticket.slice(0, ticket.lastIndexOf("-"));

/** Why a new ticket is not in its sprint. No press here puts it there: that is done in Jira. */
export function SprintLine({ why, detail }: Note) {
	const { t } = useMessages(messages);
	return (
		<p className={styles.waitLine} data-jira-step="sprint">
			{t("notInSprint", why)} {t("failure", why, detail)}
		</p>
	);
}

/** What became of the steps, a line for each that says something. */
export function StepLines({ steps }: { readonly steps: Steps }) {
	const { t } = useMessages(messages);
	const lines = (["move", "link", "comment"] as const).map((which) => {
		const step = steps[which];
		return { which, words: wordsOf(step), note: step.kind === "failed" ? step.note : undefined };
	});
	function wordsOf(step: Step): string | undefined {
		switch (step.kind) {
			case "off":
			case "done":
				return undefined;
			case "stands":
				return t("stands", step.status, step.why);
			case "needs":
				return t("needs", step.status);
			case "failed":
				return t("failure", step.note.why, step.note.detail);
		}
	}
	return lines.map(({ which, words, note }) =>
		words === undefined ? null : (
			<p className={styles.waitLine} data-jira-step={which} key={which}>
				{t("stepFailed", which, note?.why, note?.issue)} {words}
			</p>
		),
	);
}

type Answer = { readonly known: JiraField; readonly entered: Entered };

/** What a person entered for the fields that the moves of one project asked for. */
export type Answers = {
	readonly asked: readonly Answer[];
	/** Takes the fields that Jira asks for now, and keeps what was entered for one before. */
	readonly ask: (fields: readonly JiraField[]) => void;
	readonly enter: (id: string, entered: Entered) => void;
	/** The answers as they go to Jira. */
	readonly entries: FieldEntry[];
	readonly isReady: boolean;
};

/**
 * The answers of one row of tickets, by the key of their project: they count for each further move there, and are gone
 * with the component that asks for them.
 */
export function useAnswers(): (project: string) => Answers {
	const [all, setAll] = useState<ReadonlyMap<string, readonly Answer[]>>(new Map());
	return (project) => {
		const asked = all.get(project) ?? [];
		const set = (change: (now: readonly Answer[]) => readonly Answer[]) =>
			setAll((now) => new Map(now).set(project, change(now.get(project) ?? [])));
		return {
			asked,
			ask: (fields) =>
				set((now) => [
					...now.filter(({ known }) => !fields.some(({ id }) => id === known.id)),
					...fields.map((known) => ({
						known,
						entered: now.find((one) => one.known.id === known.id)?.entered ?? { values: [] },
					})),
				]),
			enter: (id, entered) => set((now) => now.map((one) => (one.known.id === id ? { ...one, entered } : one))),
			entries: asked.flatMap(({ known, entered }) => (entered.values.length === 0 ? [] : [entryOf(known, entered)])),
			isReady: asked.every(
				({ known, entered }) =>
					entered.values.length > 0 &&
					wrongOf(known, entered) === undefined &&
					(known.kind !== "person" || entered.ids !== undefined),
			),
		};
	};
}

/** The fields that a move in `project` asked for, filled in with what was entered the last time. */
export function AnswerFields({
	held,
	project,
	answers: { asked, enter },
}: {
	readonly held: HeldDesk;
	readonly project: string;
	readonly answers: Answers;
}) {
	const { t } = useMessages(messages);
	if (asked.length === 0) return null;
	return (
		<section aria-label={t("forMove")} className={styles.tell} data-jira-answers="">
			<strong className={styles.sheetHeading}>{t("forMove")}</strong>
			{asked.map(({ known, entered }) => {
				const wrong = entered.values.length === 0 ? undefined : wrongOf(known, entered);
				return (
					<div className={styles.field} key={`${project} ${known.id}`}>
						<span className={styles.editorLabel}>{known.name}</span>
						<FieldControl
							entered={entered}
							held={held}
							known={known}
							label={known.name}
							onEnter={(next) => enter(known.id, next)}
							project={project}
							rows={4}
						/>
						{wrong === undefined ? null : (
							<p className={styles.problem}>{t("problem", wrong.why, wrong.detail, "")}</p>
						)}
					</div>
				);
			})}
		</section>
	);
}

type MoveProps = {
	readonly held: HeldDesk;
	/** The key of the project where the ticket is now. */
	readonly project: string;
	readonly onMoved: () => void;
};

/** Moves the ticket of a pair to "done" by one press. */
export function MoveTicket({
	pair: { issue, ticket },
	site,
	...props
}: MoveProps & { readonly pair: Link; readonly site: string }) {
	const { held } = props;
	const move = async (answers: FieldEntry[], ctx: Context) => {
		const only = { move: true, link: false, comment: false, answers };
		return (await held.plain.steps({ site, of: { kind: "issue", issue }, ticket, ...only }, ctx)).move;
	};
	return <MoveByPress {...props} move={move} ticket={ticket} />;
}

/** The press for a move, which `move` does, with the fields that Jira asks for. Its answers are for this ticket only. */
export function MoveByPress({
	held,
	ticket,
	project,
	move,
	onMoved,
}: MoveProps & {
	readonly ticket: string;
	readonly move: (answers: FieldEntry[], ctx: Context) => Promise<Step>;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(held);
	const answers = useAnswers()(project);
	const [step, setStep] = useState<Step | null>(null);
	const isAsking = step?.kind === "needs";
	const press = async () => {
		const result = await action.run((ctx) => move(answers.entries, ctx));
		if (result.kind !== "done") return;
		setStep(result.value);
		if (result.value.kind === "needs") answers.ask(result.value.fields);
		if (result.value.kind === "done") onMoved();
	};
	return (
		<div className={styles.move} data-jira-move={ticket}>
			{step === null ? null : <StepLines steps={{ move: step, link: { kind: "off" }, comment: { kind: "off" } }} />}
			{isAsking ? <AnswerFields {...{ answers, held, project }} /> : null}
			<Button
				aria-label={t("moveWhat", ticket)}
				disabled={!online || action.pending || (isAsking && !answers.isReady)}
				hierarchy="secondary"
				onClick={() => void press()}
			>
				{t("moveNow")}
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}
