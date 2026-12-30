// The drafts of all repositories: each one a card that can be edited, and the way of each to Jira.

import { Button, CopyButton, Notice, TextArea } from "@earendil-works/elanor-react";
import {
	AutoAwesomeIcon,
	ConfirmPopover,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	SearchIcon,
	useAction,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import {
	fieldIn,
	fieldsOf,
	isSummary,
	isWritable,
	losesText,
	problemsOf,
	shownFields,
	textOf,
	ticketOf,
} from "./check.ts";
import { FieldEditor } from "./field-editor.tsx";
import { type HeldDesk, useAims, useOnline, useProjects, useTold } from "./hold.ts";
import styles from "./jira.module.css";
import type { Project } from "./jira-board.ts";
import { messages } from "./messages.ts";
import { type Aim, type Draft, type DraftId, type Lacks, SETTLE_MS } from "./own.ts";
import { Empty } from "./states.tsx";
import { SprintLine } from "./steps-view.tsx";
import { SubmitSheet } from "./submit-sheet.tsx";
import { TargetChoice } from "./target-choice.tsx";
import { TicketCardView } from "./ticket-card.tsx";

/** The list. */
export function DraftList({ held, drafts }: { readonly held: HeldDesk; readonly drafts: readonly Draft[] }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const { jira } = held.data.setup;
	const projects = useProjects(held).last?.value ?? [];
	const aims = useAims(
		held,
		drafts.filter(({ state }) => state.kind === "open"),
	);
	/** What the tickets lack that this page made or found. */
	const [lacks, setLacks] = useState<ReadonlyMap<DraftId, Lacks>>(new Map());
	const lacksAt = (id: DraftId) => (its: Lacks) => setLacks((now) => new Map(now).set(id, its));
	const rows = [...drafts].sort((a, b) => b.at - a.at || a.issue.number - b.issue.number);
	const asked = rows.find(({ id, state }) => state.kind === "open" && sheet.isOpen(`submit-${id}`));
	if (rows.length === 0) return <Empty title={t("noDrafts")}>{t("noDraftsHow")}</Empty>;
	return (
		<>
			{aims.failed.map(({ project, type, error }) => (
				<Notice.Root data-jira-aim-failed="" key={`${project} ${type}`} semantic="warning">
					<Notice.Icon />
					<Notice.Title>
						{t("target", project, type)}: {error}
					</Notice.Title>
					<Notice.Actions>
						<Notice.Action disabled={aims.pending} onClick={aims.again}>
							{t("retry")}
						</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			))}
			<ul className={styles.cards}>
				{rows.map((draft) => (
					<DraftItem
						aim={aims.of(draft)}
						draft={draft}
						held={held}
						key={draft.id}
						onSubmit={jira.kind === "ready" ? () => sheet.open(`submit-${draft.id}`) : undefined}
						lacks={lacks.get(draft.id)}
						onThere={lacksAt(draft.id)}
						projects={projects}
					/>
				))}
			</ul>
			{asked === undefined || jira.kind !== "ready" ? null : (
				<SubmitSheet
					aim={aims.of(asked)}
					draft={asked}
					held={held}
					onClose={() => sheet.close()}
					onThere={lacksAt(asked.id)}
					site={jira.site}
				/>
			)}
		</>
	);
}

function DraftItem({
	held,
	draft,
	aim,
	projects,
	lacks,
	onThere,
	onSubmit,
}: {
	readonly held: HeldDesk;
	readonly draft: Draft;
	readonly aim: Aim | undefined;
	readonly projects: readonly Project[];
	/** `undefined`: this page neither made nor found its ticket. */
	readonly lacks: Lacks | undefined;
	readonly onThere: (lacks: Lacks) => void;
	/** `undefined`: Jira can't be used now. */
	readonly onSubmit: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const [editing, setEditing] = useState(false);
	const [part, setPart] = useState<string | null>(null);
	const { state, issue, work, project, type, fields } = draft;
	const isOpen = state.kind === "open";
	const problems = isOpen ? problemsOf(fields, aim) : [];
	const ticket = ticketOf(draft, aim);
	const ofPart = new Map(problems.map(({ field, why, detail }) => [field, t("problem", why, detail, "")]));
	const asked = new Set(["summary", ...ticket.parts.map(({ id }) => id)]);
	const others = problems.filter(({ field }) => !asked.has(field));
	const field = shownFields(fields, aim).find((one) => (part === "summary" ? isSummary(one) : one.field === part));
	const known = field === undefined || aim?.kind !== "form" ? undefined : fieldIn(fieldsOf(aim.form), field.field);
	const open =
		part === null || field === undefined
			? null
			: {
					part,
					editor: (
						<FieldEditor
							aim={aim}
							draft={draft}
							field={field}
							held={held}
							key={part}
							onClose={() => setPart(null)}
						/>
					),
				};
	return (
		<li className={styles.item} data-jira-draft-id={draft.id} data-jira-state={state.kind}>
			<div className={styles.itemMeta}>
				{work !== undefined ? (
					<strong className={`${styles.storyTitle} ${styles.grow}`}>{t("storyOf", issue.title)}</strong>
				) : (
					<a
						className={`${styles.issueLink} ${styles.grow}`}
						href={issue.url}
						rel="noreferrer noopener"
						target="_blank"
						title={issue.title}
					>
						{t("fromIssue", issue.number)}
					</a>
				)}
				{isOpen && projects.length > 0 && (editing || aim?.kind === "none") ? (
					<Retarget draft={draft} held={held} projects={projects} />
				) : project === "" ? null : (
					<span className={styles.targetBadge}>{t("target", project, type)}</span>
				)}
			</div>
			{isOpen && editing ? <Told held={held} isThere={aim?.kind === "form"} /> : null}
			<TicketCardView
				ticket={ticket}
				{...(isOpen && editing ? { editing: { open, onOpen: setPart, problems: ofPart } } : {})}
			/>
			{isOpen && losesText(fields, aim) ? <p className={styles.quiet}>{t("noText", type)}</p> : null}
			{others.map(({ field: id, name, why, detail }) => (
				<p className={styles.problem} data-jira-problem="" key={`${id} ${why}`}>
					{t("problem", why, detail, name)}
				</p>
			))}
			{isOpen && !editing && problems.length > others.length ? (
				<p className={styles.problem} data-jira-problem="">
					{t("notReady", problems.length - others.length)}
				</p>
			) : null}
			<StateLine draft={draft} />
			{lacks?.link == null ? null : (
				<p className={styles.problem} data-jira-unlinked="">
					{t("noWebLink", lacks.link.why, lacks.link.issue)} {t("failure", lacks.link.why, lacks.link.detail)}
				</p>
			)}
			{lacks?.sprint == null ? null : <SprintLine {...lacks.sprint} />}
			<Acts
				draft={draft}
				editing={editing}
				held={held}
				onEdit={() => {
					setPart(null);
					setEditing(!editing);
				}}
				onSubmit={onSubmit}
				onThere={onThere}
			/>
			{isOpen && editing && known !== undefined && !isWritable(known) ? (
				<p className={styles.quiet}>{t("cannotFill")}</p>
			) : null}
		</li>
	);
}

/** Tells that the form shows. A component of its own, so that each opening of the draft counts. */
function Told({ held, isThere }: { readonly held: HeldDesk; readonly isThere: boolean }) {
	useTold(held, "form", isThere);
	return null;
}

/** Another project or type for a draft. */
function Retarget({
	held,
	draft: { id, version, project, type },
	projects,
}: {
	readonly held: HeldDesk;
	readonly draft: Draft;
	readonly projects: readonly Project[];
}) {
	const action = useAction(held);
	return (
		<>
			<TargetChoice
				onPick={(next) => void action.run((ctx) => held.plain.retarget({ id, version, ...next }, ctx))}
				projects={projects}
				target={{ project, type }}
			/>
			<ErrorLine text={action.error} />
		</>
	);
}

/** What a draft waits for, or what went wrong last. */
function StateLine({ draft: { state } }: { readonly draft: Draft }) {
	const { t } = useMessages(messages);
	switch (state.kind) {
		case "open":
			return state.note === null ? null : (
				<output className={styles.problem} data-jira-note={state.note.why}>
					{t("failure", state.note.why, state.note.detail)}
					{state.note.why === "other-site" || state.note.why === "other-account" ? ` ${t("triedWhat")}` : ""}
				</output>
			);
		case "writing":
		case "sending":
			return <output className={styles.waitLine}>{t(state.kind)}</output>;
		case "unknown":
			return (
				<Notice.Root defaultOpen data-jira-unknown="" semantic="warning">
					<Notice.Icon />
					<Notice.Trigger>{t("unknown")}</Notice.Trigger>
					<Notice.Detail>
						{t("unknownWhat", state.lost + SETTLE_MS)} {state.note.detail}
					</Notice.Detail>
				</Notice.Root>
			);
		case "done":
			return null;
	}
}

/** The actions of a draft. */
function Acts({
	held,
	draft,
	editing,
	onEdit,
	onSubmit,
	onThere,
}: {
	readonly held: HeldDesk;
	readonly draft: Draft;
	readonly editing: boolean;
	readonly onEdit: () => void;
	readonly onSubmit: (() => void) | undefined;
	readonly onThere: (lacks: Lacks) => void;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(held);
	const [copyFailed, setCopyFailed] = useState(false);
	const { id, version, state, fields, tried } = draft;
	const seen = { id, version };
	const words = fields.filter(({ write }) => write !== "").map(({ label }) => label);
	const look = async () => {
		const result = await action.run((ctx) => held.plain.look({ id }, ctx));
		if (result.kind === "done") onThere(result.value);
	};
	if (state.kind === "writing" || state.kind === "sending") return null;
	return (
		<>
			<div className={styles.itemActs}>
				{state.kind === "open" && onSubmit !== undefined ? (
					<Button data-jira-submit="" disabled={!online} onClick={onSubmit}>
						{t("submit")}
					</Button>
				) : null}
				{state.kind === "open" ? (
					<Button data-jira-edit="" hierarchy="secondary" iconStart={<EditIcon />} onClick={onEdit}>
						{editing ? t("done") : t("editDraft")}
					</Button>
				) : null}
				{state.kind === "open" && words.length > 0 ? (
					<ConfirmPopover
						act={t("writeWords")}
						data={{ "data-jira-write-ask": "" }}
						onConfirm={async (ctx) => void (await held.plain.write(seen, ctx))}
						text={t("writeWhat", words.join(", "))}
						title={t("writeWords")}
						trigger={
							<Button data-jira-write="" hierarchy="tertiary" iconStart={<AutoAwesomeIcon />}>
								{t("writeWords")}
							</Button>
						}
					/>
				) : null}
				{state.kind === "unknown" ? (
					<Button
						data-jira-look=""
						disabled={action.pending}
						iconStart={<SearchIcon />}
						onClick={() => void look()}
					>
						{t("look")}
					</Button>
				) : null}
				{state.kind === "open" ? (
					<CopyButton
						data-jira-copy=""
						onCopyError={() => setCopyFailed(true)}
						onCopySuccess={() => setCopyFailed(false)}
						value={() => textOf(draft)}
					>
						{t("copy")}
					</CopyButton>
				) : null}
				{state.kind === "done" ? (
					<Button
						data-jira-hide=""
						disabled={action.pending}
						hierarchy="tertiary"
						onClick={() => void action.run((ctx) => held.plain.drop(seen, ctx))}
					>
						{t("hide")}
					</Button>
				) : (
					<ConfirmPopover
						act={t("drop")}
						data={{ "data-jira-drop-ask": "" }}
						onConfirm={async (ctx) => void (await held.plain.drop(seen, ctx))}
						text={state.kind === "unknown" || tried !== null ? t("dropUnknownAsk") : t("dropAsk")}
						title={t("drop")}
						trigger={
							<Button data-jira-drop="" hierarchy="tertiary" iconStart={<DeleteIcon />}>
								{t("drop")}
							</Button>
						}
					/>
				)}
			</div>
			{/* Only a secure page (https, localhost) may write to the clipboard. */}
			{copyFailed ? (
				<>
					<p className={styles.quiet}>{t("copyFailed")}</p>
					<TextArea aria-label={t("copyText")} readOnly rows={6} value={textOf(draft)} />
				</>
			) : null}
			<ErrorLine text={action.error} />
		</>
	);
}
