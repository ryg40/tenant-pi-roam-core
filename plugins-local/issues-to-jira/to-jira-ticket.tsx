// One issue in the sheet: its ticket as it would be, the press that makes or links it, and what is left to do when it
// stops here.

import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	epicFor,
	fieldIn,
	fieldsOf,
	isDescription,
	isSummary,
	problemsOf,
	shownFields,
	unseenFields,
	valuesOf,
} from "./check.ts";
import { Choice } from "./choice.tsx";
import { FieldControl } from "./field-control.tsx";
import {
	type Entered,
	EnteringFor,
	FieldsFor,
	ForAllTickets,
	freshId,
	type HeldDesk,
	NOTHING_ENTERED,
	type Target,
	type TicketChoice,
	useDraftRows,
	useForProject,
	useOnline,
	useReading,
	useTold,
} from "./hold.ts";
import { linkedRow, nameOf, ownerOf, type Row, type StoryOf, subjectOf, urlsOf } from "./issue-rows.ts";
import styles from "./jira.module.css";
import type { FormField, Project } from "./jira-board.ts";
import type { Lookup } from "./lists.ts";
import { messages } from "./messages.ts";
import {
	type DraftField,
	isFor,
	isUnsettled,
	type Lacks,
	type Note,
	ownerOfDraft,
	SETTLE_MS,
	type Steps,
} from "./own.ts";
import {
	AnswerFields,
	type Answers,
	isLeft,
	isStop,
	joinedSteps,
	leftOf,
	projectOf,
	SprintLine,
	StepLines,
} from "./steps-view.tsx";
import { StoryNotes } from "./story-notes.tsx";
import { TicketPick } from "./ticket-pick.tsx";
import type { Outcome } from "./to-jira-sheet.tsx";

type Through = Omit<Outcome, "row">;

/** A ticket that is there, with what its press came to. */
type There = Through & { readonly ticket: string; readonly steps: Steps };

/** What became of the press here; the row goes on only when nothing holds it. */
type Stopped =
	/** Jira made no ticket. */
	| { readonly kind: "refused"; readonly note: Note }
	/** The ticket is there, and something of it waits for an answer, for Jira, or for the person to read it. */
	| ({ readonly kind: "there" } & There);

/** The value of the choice of the type that opens the search. */
const OTHER = "\u0000other";
const LINK = "\u0000link ";
/** Nothing is chosen: Jira could not say whether there is a ticket. */
const OPEN = "\u0000open";

/** The issue `row`. Give it a `key` of the issue. */
export function OneTicket({
	held,
	row: listed,
	lookup,
	answers: answersFor,
	site,
	projects,
	target,
	isFirst,
	foot,
	onEpicField,
	onOutcome,
	onDrafts,
	onClose,
}: {
	readonly held: HeldDesk;
	/** The row of the issue as it is now. */
	readonly row: Row;
	readonly lookup: Lookup;
	/** The answers for the moves of a project. */
	readonly answers: (project: string) => Answers;
	readonly site: string;
	readonly projects: readonly Project[];
	readonly target: Target;
	/** Whether no issue was before it: then the dialog gives the focus. */
	readonly isFirst: boolean;
	/** The place of its buttons in the dialog. */
	readonly foot: HTMLElement | null;
	/** Tells the epic field of the type that shows: `null` for none, `undefined` while it is not known. */
	readonly onEpicField: (field: FormField | null | undefined) => void;
	readonly onOutcome: (outcome: Through) => void;
	/** Goes to the page of the drafts. */
	readonly onDrafts: () => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { issue, repository, proposed, isLooked, epicOf } = listed;
	const online = useOnline();
	const action = useAction(held);
	const answers = answersFor(target.project);
	const [{ move, comment }] = usePageSlot(ForAllTickets);
	const { epic, sprint } = useForProject(site, target.project, epicOf);
	const [entering, setEntering] = usePageSlot(EnteringFor, issue.url);
	const [stopped, setStopped] = useState<Stopped | null>(null);
	/** What the page knows now of a ticket of this issue: `""` for "there is none", or its key. */
	const known = isLooked
		? (proposed?.key ?? "")
		: lookup.error !== undefined && !lookup.pending
			? "failed"
			: "looking";
	const { choice } = entering;
	const isNewByHand = choice?.kind === "new" && choice.over === known;
	const link = choice?.kind === "link" ? choice.key : isNewByHand ? null : (proposed?.key ?? null);
	const row = linkedRow(listed, link);
	const { story } = row;
	const of = subjectOf(row);
	/** What a look in Jira said of the ticket that it found. */
	const [found, setFound] = useState<Lacks | null>(null);
	const [isPicking, setPicking] = useState(false);
	/** The same for each press here. It ends with the sheet: from then on its draft belongs to the page of the drafts. */
	const [id] = useState(freshId);
	const drafts = useDraftRows()?.filter((one) => isFor(one, story?.work, urlsOf(row)));
	const draft = drafts?.find((one) => one.id === id);
	const isLost = draft?.state.kind === "unknown";
	/** What the last press sent for a story: once the ticket is there, the row of the list says nothing of it. */
	const [sent, setSent] = useState<StoryOf | undefined>(undefined);
	const isOut = action.pending || isLost || draft?.state.kind === "done" || stopped?.kind === "there";
	const notes = isOut ? (sent ?? story) : story;
	const isSending = drafts?.some(({ state }) => state.kind === "sending");
	/** Without the answer of Jira a new ticket can be the second one: then only a person can decide for it. */
	const mayMake = isLooked || (known === "failed" && isNewByHand);
	const project = projects.find(({ key }) => key === target.project);
	const type = typeOf(project, entering.type, target.type, row);
	/** What a form and what is entered into it belong to. */
	const formOf = `${site}\n${target.project}\n${type}`;
	const [entered, setEntered] = usePageSlot(FieldsFor, `${issue.url}\n${formOf}`);
	const plan = useReading([formOf, ...urlsOf(row)].join("\n"), (_fresh, ctx) =>
		held.plain.plan({ of, project: target.project, type }, ctx),
	);
	const { last, error } = plan;
	const aim = last?.value.aim;
	const form = aim?.kind === "form" ? aim.form : undefined;
	/** Whether the draft of another sheet lost its answer: then nothing goes out from here. */
	const isElsewhere = drafts?.some((one) => one !== draft && isUnsettled(one));
	useTold(held, "form", form !== undefined && link === null && !isPicking && isElsewhere === false);
	const epicField = aim === undefined ? undefined : (form?.epic ?? null);
	useEffect(() => onEpicField(epicField), [epicField, onEpicField]);
	// The focus goes to the new issue, never to the button that makes a ticket: each one needs its own press.
	const one = useRef<HTMLElement>(null);
	useEffect(() => {
		if (!isFirst) one.current?.focus();
	}, [isFirst]);
	// The pressed button is gone, and on a phone the reason stands below the settings: the focus brings it into view.
	const isStopped = stopped?.kind === "there" || isLost;
	useEffect(() => {
		if (isStopped) one.current?.focus();
	}, [isStopped]);

	const epicRow: DraftField[] =
		epicField == null
			? []
			: [{ field: epicField.id, label: epicField.name, write: "", values: textIn(epicFor(epicField, epic)) }];
	const own: DraftField[] = [
		{
			field: "summary",
			label: "Title",
			write: "",
			values: textIn(entering.title ?? last?.value.title ?? issue.title),
		},
		{
			field: "description",
			label: "Description",
			write: "",
			values: textIn(entering.text ?? last?.value.text ?? ""),
		},
	];
	const fields = [...own, ...entered, ...epicRow];
	const problems = aim === undefined ? [] : problemsOf(fields, aim);
	const formFields = form === undefined ? [] : fieldsOf(form);
	const isPlace = ({ field }: DraftField) =>
		isSummary({ field }) || isDescription({ field }) || fieldIn(formFields, field)?.id === form?.epic?.id;
	const needed = problems.flatMap(
		({ field }) => formFields.find(({ id, required }) => id === field && required) ?? [],
	);
	const shown = [
		...shownFields(fields, aim),
		...needed.map(({ id, name }): DraftField => ({ field: id, label: name, write: "", values: [] })),
	].filter((one, at, all) => !isPlace(one) && all.findIndex(({ field }) => field === one.field) === at);
	const isMoved = move && issue.closed !== null;
	const asksForMove = isMoved && link === null && answers.asked.length > 0;
	const isReady =
		link !== null ||
		(drafts !== undefined &&
			mayMake &&
			aim !== undefined &&
			problems.length === 0 &&
			(!asksForMove || answers.isReady));
	/** Jira could not say it, and the person has not chosen yet. */
	const isUndecided = known === "failed" && !isNewByHand;
	const filled = unseenFields(fields, aim).filter(({ id }) => id !== epicField?.id);

	const goOn = (outcome: Through) => {
		setEntering(NOTHING_ENTERED);
		setEntered([]);
		onOutcome(outcome);
	};
	const stopAt = ({ ticket, steps, ...more }: There) => {
		if (steps.move.kind === "needs") answersFor(projectOf(ticket)).ask(steps.move.fields);
		setStopped({ kind: "there", ticket, steps, ...more });
	};
	const through = (there: There) => (isWaiting(there.steps) ? stopAt(there) : goOn(there));
	const press = () =>
		action.run(async (ctx) => {
			setStopped(null);
			setSent(story);
			const where = { site, of };
			const owner = ownerOf(row);
			if (link !== null) {
				// The ticket can have another key by now, and the pair has that one.
				const ticket = await held.plain.link({ ...where, ticket: link }, ctx);
				const wanted = { move: false, link: true, comment, answers: [] };
				const steps = await held.plain.steps({ site, of: owner, ticket, ...wanted }, ctx);
				through({ ticket, isNew: false, of: owner, steps, sprint: null });
				return;
			}
			const content = {
				project: target.project,
				type,
				sprint,
				fields: fields.map(({ write: _none, ...one }) => one),
			};
			const after = { move: isMoved, comment, answers: isMoved ? answers.entries : [] };
			const made = await held.plain.ticket({ ...where, id, ...content, ...after }, ctx);
			if (made.kind === "refused") setStopped({ kind: "refused", note: made.note });
			if (made.kind !== "made") return;
			const { ticket, steps, sprint: left } = made;
			const there = { ticket, isNew: true, of: owner, steps, sprint: left };
			if (left !== null && isStop(left.why)) stopAt(there);
			else through(there);
		});
	const finish = ({ ticket, of, steps, ...more }: There) =>
		action.run(async (ctx) => {
			const wanted = { ...leftOf(steps), answers: answersFor(projectOf(ticket)).entries };
			const next = await held.plain.steps({ site, of, ticket, ...wanted }, ctx);
			through({ ticket, of, steps: joinedSteps(steps, next), ...more });
		});

	const parts = (body: ReactNode, actions: ReactNode) => (
		<section
			aria-label={nameOf(row)}
			className={styles.one}
			data-jira-to-jira={story?.work ?? issue.number}
			ref={one}
			tabIndex={-1}
		>
			{notes === undefined ? (
				<p className={styles.issueLine}>
					<a className={styles.issueLink} href={issue.url} rel="noreferrer noopener" target="_blank">
						{nameOf(row)}
					</a>
					<span className={styles.quiet}>
						{repository} · {issue.closed === null ? t("isOpen") : t("finishedOn", issue.closed)}
					</span>
				</p>
			) : (
				<>
					<strong className={styles.storyTitle}>{t("storyOf", issue.title)}</strong>
					<StoryNotes story={notes} />
				</>
			)}
			{body}
			<ErrorLine text={action.error} />
			{foot === null ? null : createPortal(actions, foot)}
		</section>
	);
	const close = (
		<Button hierarchy="tertiary" onClick={onClose}>
			{t("close")}
		</Button>
	);
	const skip = (
		<Button
			data-jira-skip=""
			disabled={action.pending}
			hierarchy="tertiary"
			onClick={() => onOutcome({ ticket: null, isNew: false, of: ownerOf(row), steps: null, sprint: null })}
		>
			{t("skip")}
		</Button>
	);

	if (stopped?.kind === "there") {
		const { ticket, isNew, steps, sprint: left } = stopped;
		const project = projectOf(ticket);
		const forMove = answersFor(project);
		const asks = steps.move.kind === "needs";
		const isHeld = Object.values(steps).some((one) => one.kind === "failed" && isStop(one.note.why));
		return parts(
			<>
				<p data-jira-there={ticket}>{t(isNew ? "madeOne" : "linkedOne", ticket)}</p>
				{left === null ? null : <SprintLine {...left} />}
				<StepLines steps={steps} />
				{asks ? <AnswerFields answers={forMove} held={held} project={project} /> : null}
			</>,
			<>
				{Object.values(steps).some(isLeft) ? (
					<Button
						data-jira-finish=""
						disabled={!online || action.pending || (asks && !forMove.isReady)}
						onClick={() => void finish(stopped)}
					>
						{asks ? t("finishIt") : t("retry")}
					</Button>
				) : null}
				{isHeld ? (
					close
				) : (
					<Button data-jira-leave="" disabled={action.pending} hierarchy="tertiary" onClick={() => goOn(stopped)}>
						{t("leaveIt")}
					</Button>
				)}
			</>,
		);
	}
	if (draft?.state.kind === "unknown")
		return parts(
			<div className={styles.problem} data-jira-unknown="" role="alert">
				<strong>{t("unknown")}</strong>
				<p>{t("lostHere", draft.state.lost + SETTLE_MS)}</p>
			</div>,
			<>
				<Button
					data-jira-look=""
					disabled={!online || action.pending}
					onClick={() => void action.run(async (ctx) => setFound(await held.plain.look({ id: draft.id }, ctx)))}
				>
					{t("look")}
				</Button>
				{close}
			</>,
		);
	if (draft?.state.kind === "done") {
		const { key } = draft.state;
		const before: Steps = { move: { kind: "off" }, link: linkAfter(found), comment: { kind: "off" } };
		const sprint = found?.sprint ?? null;
		// The ticket can be in another project than the one that shows.
		const project = projectOf(key);
		const forMove = answersFor(project);
		return parts(
			<>
				<p data-jira-there={key}>{t("foundOne", key)}</p>
				{sprint === null ? null : <SprintLine {...sprint} />}
				<StepLines steps={before} />
				{isMoved ? <AnswerFields answers={forMove} held={held} project={project} /> : null}
			</>,
			<>
				<Button
					data-jira-finish=""
					disabled={!online || action.pending || (isMoved && !forMove.isReady)}
					onClick={() =>
						void action.run(async (ctx) => {
							const wanted = {
								...{ move: isMoved, link: before.link.kind !== "done", comment },
								answers: isMoved ? forMove.entries : [],
							};
							// The draft has the issues of its press: the list can say others by now.
							const of = ownerOfDraft(draft);
							const steps = await held.plain.steps({ site, of, ticket: key, ...wanted }, ctx);
							// The pair says it from now on.
							await held.plain.drop({ id: draft.id, version: draft.version }, ctx);
							through({ ticket: key, isNew: true, of, steps: joinedSteps(before, steps), sprint });
						})
					}
				>
					{t("finishIt")}
				</Button>
				{close}
			</>,
		);
	}
	if (isElsewhere)
		return parts(
			<p className={styles.problem} data-jira-elsewhere="">
				{t("lostElsewhere")}
			</p>,
			<>
				<Button data-jira-to-drafts="" onClick={onDrafts}>
					{t("toDrafts")}
				</Button>
				{skip}
			</>,
		);
	const holds = stopped?.kind === "refused" && isStop(stopped.note.why);
	return parts(
		<>
			<div className={styles.field}>
				<span className={styles.editorLabel}>{t("typeOrLink")}</span>
				<Choice
					data="type"
					items={[
						...(project?.types.map(({ name }) => ({ value: name, label: t("newOne", name) })) ?? []),
						...linksOf(proposed?.key, link).map((key) => ({ value: `${LINK}${key}`, label: t("linkTo", key) })),
						{ value: OTHER, label: t("otherTicket") },
						...(isUndecided ? [{ value: OPEN, label: t("chooseOne") }] : []),
					]}
					label={t("typeOrLink")}
					onPick={(next) => {
						setPicking(next === OTHER);
						if (next === OTHER || next === OPEN) return;
						const choice: TicketChoice = next.startsWith(LINK)
							? { kind: "link", key: next.slice(LINK.length) }
							: { kind: "new", over: known };
						setEntering((now) => ({ ...now, choice, type: choice.kind === "new" ? next : now.type }));
					}}
					value={isPicking ? OTHER : link !== null ? `${LINK}${link}` : isUndecided ? OPEN : type}
				/>
			</div>
			{link !== null || isLooked ? null : known === "looking" ? (
				<output className={styles.waitLine} data-jira-looking="">
					{t("looking")}
				</output>
			) : (
				<p className={styles.problem} data-jira-look-failed="">
					{t("lookFailed")} {lookup.error}{" "}
					<Button disabled={!online} hierarchy="secondary" onClick={lookup.again}>
						{t("retry")}
					</Button>
				</p>
			)}
			{link !== null && proposed?.key === link ? <p className={styles.quiet}>{t("proposedWhy", link)}</p> : null}
			{link !== null && ((epic ?? "") !== "" || sprint !== "") ? (
				<p className={styles.quiet}>{t("onlyNew")}</p>
			) : null}
			{link === null && !isPicking ? (
				<>
					<div className={styles.field}>
						<span className={styles.editorLabel}>{t("summary")}</span>
						<Input
							aria-label={t("summary")}
							autoComplete="off"
							data-jira-title=""
							onValueChange={(next) => setEntering((now) => ({ ...now, title: next }))}
							value={own[0]!.values[0] ?? ""}
						/>
					</div>
					{last === undefined ? (
						error === undefined ? (
							<p className={styles.quiet}>{t("reading")}</p>
						) : null
					) : form?.template === null ? (
						<p className={styles.quiet}>{t("noText", type)}</p>
					) : (
						<div className={styles.field}>
							<span className={styles.editorLabel}>{t("text")}</span>
							<TextArea
								aria-label={t("text")}
								data-jira-text=""
								onChange={(event) => {
									const text = event.currentTarget.value;
									setEntering((now) => ({ ...now, text }));
								}}
								rows={9}
								value={own[1]!.values[0] ?? ""}
							/>
							<p className={styles.quiet}>{t("hints")}</p>
						</div>
					)}
					{shown.map((one) => (
						<div className={styles.field} key={`${formOf} ${one.field}`}>
							<span className={styles.editorLabel}>{one.label}</span>
							<FieldControl
								entered={one}
								held={held}
								known={fieldIn(formFields, one.field) ?? { kind: "line", choices: null }}
								label={one.label}
								onEnter={(next) => setEntered((now) => withField(now, one, next))}
								project={target.project}
								rows={4}
							/>
						</div>
					))}
					{epicField === null && (epic ?? "") !== "" ? (
						<p className={styles.quiet}>{t("noEpicHere", type)}</p>
					) : null}
					{filled.length === 0 ? null : (
						<p className={styles.quiet}>
							{t(
								"alsoFilled",
								filled.map(({ name, value }) => `${name} (${valuesOf(value).values.join(", ")})`).join(", "),
							)}
						</p>
					)}
					{asksForMove ? <AnswerFields {...{ answers, held }} project={target.project} /> : null}
					{move && issue.closed === null ? <p className={styles.quiet}>{t("openStays")}</p> : null}
				</>
			) : null}
			{isPicking || (link === null && proposed === undefined) ? (
				<TicketPick
					held={held}
					onPick={({ key }) => {
						setPicking(false);
						setEntering((now) => ({ ...now, choice: { kind: "link", key } }));
					}}
					title={issue.title}
				/>
			) : null}
			{link === null && !isPicking
				? problems.map(({ field, name, why, detail }) => (
						<p className={styles.problem} data-jira-problem="" key={`${field} ${why}`}>
							{t("problem", why, detail, name)}
						</p>
					))
				: null}
			{error === undefined ? null : (
				<p className={styles.problem}>
					{error} <Button onClick={plan.again}>{t("retry")}</Button>
				</p>
			)}
			{draft?.state.kind === "open" && draft.tried !== null ? (
				<p className={styles.quiet}>{t("failure", "absent", "")}</p>
			) : null}
			{stopped?.kind === "refused" ? (
				<p className={styles.problem} data-jira-refused={stopped.note.why} role="alert">
					{t("notMade")} {t("failure", stopped.note.why, stopped.note.detail)}
				</p>
			) : null}
			{action.pending ? <output className={styles.waitLine}>{t("submitting")}</output> : null}
		</>,
		<>
			<Button
				data-jira-make-one=""
				disabled={!online || action.pending || !isReady || isPicking || isSending}
				onClick={() => void press()}
			>
				{link !== null ? t("linkTo", link) : holds ? t("retry") : t("submitNow")}
			</Button>
			{holds ? close : skip}
		</>,
	);
}

/** Whether a step needs an answer, or met what the next ticket would meet too. */
const isWaiting = (steps: Steps) =>
	Object.values(steps).some((one) => one.kind === "needs" || (one.kind === "failed" && isStop(one.note.why)));

/** The web link of a ticket that a look found, as the look left it; `null`: no look here says it. */
function linkAfter(found: Lacks | null): Steps["link"] {
	if (found === null) return { kind: "off" };
	return found.link === null ? { kind: "done" } : { kind: "failed", note: found.link };
}

const textIn = (text: string) => (text.trim() === "" ? [] : [text]);

const linksOf = (...keys: readonly (string | null | undefined)[]) => [...new Set(keys.flatMap((key) => key ?? []))];

/** `fields` with other values in the row of `one`. */
const withField = (fields: readonly DraftField[], one: DraftField, { values, ids }: Entered): DraftField[] => [
	...fields.filter(({ field }) => field !== one.field),
	{ field: one.field, label: one.label, write: "", values, ...(ids === undefined ? {} : { ids }) },
];

/**
 * The type that the person chose, else a story for a workstream and a bug for an issue with such a label, else the one
 * that they used last.
 */
function typeOf(project: Project | undefined, chosen: string | null, last: string, { issue, story }: Row): string {
	const types = project?.types ?? [];
	const isBug = issue.labels.some((label) => /\b(?:bug|defect|fehler)\b/i.test(label));
	const mark = story !== undefined ? "story" : isBug ? "bug" : undefined;
	const type =
		types.find(({ name }) => name === chosen) ??
		types.find((one) => one.mark === mark) ??
		types.find(({ name }) => name === last) ??
		types[0];
	return type?.name ?? "";
}
