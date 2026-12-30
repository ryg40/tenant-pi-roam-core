// The sheet that brings issues to Jira, one after the other. Each press covers one ticket, and the next issue shows at
// once. A lost answer, a refused sign-in or a Jira that is too busy stops the row there.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { ForAllPart } from "./for-all.tsx";
import { Frame } from "./frame.tsx";
import { type HeldDesk, LastTarget, useOnline, useProjects } from "./hold.ts";
import { nameOf, type Row } from "./issue-rows.ts";
import styles from "./jira.module.css";
import type { FormField } from "./jira-board.ts";
import { JiraState } from "./jira-state.tsx";
import type { Lookup } from "./lists.ts";
import { messages } from "./messages.ts";
import type { Note, Owner, Steps } from "./own.ts";
import {
	AnswerFields,
	type Answers,
	isLeft,
	joinedSteps,
	leftOf,
	projectOf,
	SprintLine,
	StepLines,
	useAnswers,
} from "./steps-view.tsx";
import { targetOf } from "./target-choice.tsx";
import { OneTicket } from "./to-jira-ticket.tsx";

/** What became of one issue of the row. */
export type Outcome = {
	readonly row: Row;
	/** `null`: the person skipped it. */
	readonly ticket: string | null;
	/** Whether the ticket is a new one. */
	readonly isNew: boolean;
	/** What the steps are for, as the sheet named it at the press. */
	readonly of: Owner;
	readonly steps: Steps | null;
	/** Why a new ticket is not in the sprint. */
	readonly sprint: Note | null;
};

/** The sheet for the issues of `chosen`, in their order. */
export function ToJiraSheet({
	held,
	chosen,
	rows,
	lookup,
	onDrafts,
	onClose,
}: {
	readonly held: HeldDesk;
	/** The rows as they were when the sheet opened. */
	readonly chosen: readonly Row[];
	/** All rows of the list as they are now: what Jira has for an issue can come after the sheet opened. */
	readonly rows: readonly Row[];
	readonly lookup: Lookup;
	/** Goes to the page of the drafts. */
	readonly onDrafts: () => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { jira } = held.data.setup;
	const [outcomes, setOutcomes] = useState<readonly Outcome[]>([]);
	const [epicField, setEpicField] = useState<FormField | null | undefined>(undefined);
	const [isSetting, setSetting] = useState(true);
	/** Where the issue puts its buttons: the dialog stays the same while the issues change. */
	const [foot, setFoot] = useState<HTMLElement | null>(null);
	const top = useRef<HTMLDivElement>(null);
	const [last] = usePageSlot(LastTarget);
	const answers = useAnswers();
	const projects = useProjects(held);
	const next = chosen[outcomes.length];
	// A list that was read again can have lost the issue.
	const row = rows.find(({ issue }) => issue.url === next?.issue.url) ?? next;
	const isThrough = row === undefined;
	useEffect(() => {
		// The button that had the focus goes with the last issue: without this the focus leaves the dialog.
		if (isThrough) top.current?.focus();
	}, [isThrough]);
	const made = outcomes.filter(({ ticket }) => ticket !== null);
	const title = row === undefined ? t("allThrough") : t("oneOf", outcomes.length + 1, chosen.length);
	const newest = outcomes.at(-1);
	const said = newest === undefined ? "" : newest.ticket === null ? t("skipped") : t("isThere", newest.ticket);
	if (jira.kind !== "ready" || projects.last === undefined || projects.last.value.length === 0)
		return (
			<Frame data="to-jira" onClose={onClose} title={t("toJiraTitle")}>
				<div className={styles.sheet}>
					<JiraState held={held} />
					{jira.kind === "ready" && projects.last === undefined && projects.error === undefined ? (
						<p className={styles.quiet}>{t("reading")}</p>
					) : null}
				</div>
			</Frame>
		);
	const target = targetOf(projects.last.value, last);
	const { site } = jira;
	const before = <Before {...{ answers, held, outcomes, site }} onChange={setOutcomes} />;
	return (
		<Frame
			actions={
				row === undefined ? (
					<Button data-jira-end="" onClick={onClose}>
						{t("close")}
					</Button>
				) : (
					<div className={styles.bar} ref={setFoot} />
				)
			}
			data="to-jira"
			focus={top}
			onClose={onClose}
			title={title}
		>
			<div className={styles.sheet} ref={top} tabIndex={-1}>
				<output className={styles.hidden}>{`${said} ${title}`}</output>
				{row === undefined ? (
					<p>{t("throughCount", made.length, outcomes.length - made.length)}</p>
				) : (
					<>
						<ForAllPart
							{...{ epicField, held, site, target }}
							epicOf={row.epicOf}
							isOpen={isSetting}
							onOpen={setSetting}
							projects={projects.last.value}
						/>
						<OneTicket
							foot={foot}
							isFirst={outcomes.length === 0}
							key={row.issue.url}
							onEpicField={setEpicField}
							onOutcome={(outcome) => {
								// They stay for the next one, in one line.
								setSetting(false);
								setOutcomes((now) => [...now, { row, ...outcome }]);
							}}
							projects={projects.last.value}
							{...{ answers, held, lookup, row, site, target, onClose, onDrafts }}
						/>
					</>
				)}
				{before}
			</div>
		</Frame>
	);
}

/** The issues that were through already, the newest first, each with what its ticket still lacks. */
function Before({
	held,
	answers,
	outcomes,
	site,
	onChange,
}: {
	readonly held: HeldDesk;
	readonly answers: (project: string) => Answers;
	readonly outcomes: readonly Outcome[];
	readonly site: string;
	readonly onChange: (change: (now: readonly Outcome[]) => readonly Outcome[]) => void;
}) {
	const { t } = useMessages(messages);
	if (outcomes.length === 0) return null;
	return (
		<section aria-label={t("before")} className={styles.tell} data-jira-before="">
			<strong className={styles.sheetHeading}>{t("before")}</strong>
			<ul className={styles.beforeRows}>
				{outcomes.toReversed().map((outcome) => (
					<li key={outcome.row.issue.url}>
						<Through
							answers={answers(projectOf(outcome.ticket ?? ""))}
							held={held}
							onSteps={(steps) =>
								onChange((now) => now.map((one) => (one.row === outcome.row ? { ...one, steps } : one)))
							}
							outcome={outcome}
							site={site}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}

function Through({
	held,
	answers,
	outcome: { row, ticket, isNew, of, steps, sprint },
	site,
	onSteps,
}: {
	readonly held: HeldDesk;
	/** Those for the project of its ticket. */
	readonly answers: Answers;
	readonly outcome: Outcome;
	readonly site: string;
	readonly onSteps: (steps: Steps) => void;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(held);
	const isAsking = steps?.move.kind === "needs";
	const words = ticket === null ? t("skipped") : isNew ? t("madeOne", ticket) : t("linkedOne", ticket);
	const retry = async () => {
		if (ticket === null || steps === null) return;
		const result = await action.run((ctx) =>
			held.plain.steps({ site, of, ticket, ...leftOf(steps), answers: answers.entries }, ctx),
		);
		if (result.kind !== "done") return;
		if (result.value.move.kind === "needs") answers.ask(result.value.move.fields);
		onSteps(joinedSteps(steps, result.value));
	};
	return (
		<div data-jira-through={ticket ?? ""}>
			<p className={styles.quiet}>
				{nameOf(row)}: <strong>{words}</strong>
			</p>
			{sprint === null ? null : <SprintLine {...sprint} />}
			{steps === null ? null : <StepLines steps={steps} />}
			{ticket !== null && isAsking ? <AnswerFields {...{ answers, held }} project={projectOf(ticket)} /> : null}
			{steps !== null && Object.values(steps).some(isLeft) ? (
				<Button
					aria-label={`${t("retry")}: ${ticket}`}
					data-jira-again={ticket ?? ""}
					disabled={!online || action.pending || (isAsking && !answers.isReady)}
					hierarchy="secondary"
					onClick={() => void retry()}
				>
					{t("retry")}
				</Button>
			) : null}
			<ErrorLine text={action.error} />
		</div>
	);
}
