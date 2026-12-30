// The list "By work": the initiatives of Travelr, their workstreams, and the issues of each. A finished workstream gets one
// story, by the same sheet as an issue; each issue can have a ticket of its own.

import { Button } from "@earendil-works/elanor-react";
import {
	CommandScope,
	ConfirmPopover,
	ErrorLine,
	useAction,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo, useRef, useState } from "react";
import { type HeldDesk, type HeldStories, useOnline, useStories } from "./hold.ts";
import { IssueRow, ListKeys, LookupTrouble } from "./issue-list.tsx";
import { type Row, rowsOf } from "./issue-rows.ts";
import styles from "./jira.module.css";
import { LinkSheet } from "./link-sheet.tsx";
import { useKnown } from "./lists.ts";
import { messages } from "./messages.ts";
import type { Issue, Link } from "./own.ts";
import { ToJiraSheet } from "./to-jira-sheet.tsx";
import type { Initiative } from "./travelr.ts";
import { listsOf, type WorkRow, workRowsOf } from "./work-rows.ts";

const SHEET = "work-to-jira";

/** The list. `initiatives`: those with something to do, as `workOf` gives them. */
export function WorkList({
	held,
	initiatives,
	pairs,
	onDrafts,
}: {
	readonly held: HeldDesk;
	readonly initiatives: readonly Initiative[];
	readonly pairs: readonly Link[];
	readonly onDrafts: () => void;
}) {
	const { t } = useMessages(messages);
	const work = useStories();
	const sheet = useSheet();
	const action = useAction(held);
	const list = useRef<HTMLDivElement>(null);
	const { jira } = held.data.setup;
	const site = jira.kind === "ready" ? jira.site : null;
	/** What the trackers said of the issues for which a sheet was opened, by their addresses. */
	const [read, setRead] = useState<ReadonlyMap<string, Issue>>(new Map());
	const lists = useMemo(() => listsOf(initiatives, read), [initiatives, read]);
	const lookup = useKnown(held, lists, pairs);
	const rows = useMemo(() => rowsOf(lists, pairs, lookup.known), [lists, pairs, lookup.known]);
	const stories = work?.data.stories.rows;
	const shown = useMemo(() => workRowsOf(initiatives, rows, stories ?? [], site), [initiatives, rows, stories, site]);
	const streams = shown.flatMap((one) => one.streams);
	const all = streams.flatMap(({ issues, story }) => (story === undefined ? issues : [...issues, story]));
	const [chosen, setChosen] = useState<Row | null>(null);
	const linked = rows.find(({ issue, pair }) => pair !== undefined && sheet.isOpen(`link-${issue.url}`));
	/** Opens the sheet once the trackers said how its issues are now: a key of Jira in their texts counts too. */
	const open = (row: Row, issues: readonly Row[]) =>
		action.run(async (ctx) => {
			const asked = issues.map(({ repository, issue: { number } }) => ({ repository, number }));
			const now = asked.length === 0 ? [] : await held.plain.issuesNow({ issues: asked }, ctx);
			setRead((before) => new Map([...before, ...now.map((issue) => [issue.url, issue] as const)]));
			setChosen(row);
			sheet.open(SHEET);
		});
	// Before the stories are here, a workstream that has one would offer a second.
	if (work === undefined) return null;
	return (
		<CommandScope>
			<ListKeys list={list} />
			<LookupTrouble lookup={lookup} />
			<ErrorLine text={action.error} />
			{work.data.oldSince === null ? null : (
				<p className={styles.quiet} data-jira-work-old="">
					{t("workOld", work.data.oldSince)}
				</p>
			)}
			<div className={styles.list} data-jira-work="" ref={list}>
				{shown.map(({ id, name, streams }, at) => (
					<details className={styles.initiative} data-jira-initiative={id} key={id} open={at === 0 || undefined}>
						<summary>
							<h2 className={styles.listTitle}>{name}</h2>
							<span className={styles.quiet}>
								{t("withoutStory", streams.filter(({ story }) => story !== undefined).length)}
							</span>
						</summary>
						{streams.map((stream) => (
							<Stream
								held={held}
								isBusy={action.pending}
								key={stream.stream.id}
								onLink={(row) => sheet.open(`link-${row.issue.url}`)}
								onMoved={lookup.again}
								onOpen={(row, issues) => void open(row, issues)}
								site={site}
								stream={stream}
								work={work}
							/>
						))}
					</details>
				))}
			</div>
			{sheet.isOpen(SHEET) && chosen !== null ? (
				<ToJiraSheet
					chosen={[chosen]}
					held={held}
					lookup={lookup}
					onClose={() => {
						sheet.close();
						lookup.again();
					}}
					onDrafts={onDrafts}
					rows={all}
				/>
			) : null}
			{linked?.pair === undefined ? null : (
				<LinkSheet held={held} key={linked.pair.ticket} link={linked.pair} onClose={() => sheet.close()} />
			)}
		</CommandScope>
	);
}

/** One workstream, with its story or the button that makes it, and its issues. */
function Stream({
	held,
	work,
	stream: { stream, issues, ticket, story },
	site,
	isBusy,
	onOpen,
	onLink,
	onMoved,
}: {
	readonly held: HeldDesk;
	readonly work: HeldStories;
	readonly stream: WorkRow;
	/** `null`: Jira can't be used now. */
	readonly site: string | null;
	readonly isBusy: boolean;
	/** Opens the sheet for `row`. `issues`: those that it is about. */
	readonly onOpen: (row: Row, issues: readonly Row[]) => void;
	readonly onLink: (row: Row) => void;
	readonly onMoved: () => void;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const { id, title, purpose, stage, milestone, milestoneDate } = stream;
	return (
		<section aria-label={title} className={styles.stream} data-jira-stream={id}>
			<div className={styles.streamHead}>
				<div className={styles.what}>
					<h3 className={styles.name}>{title}</h3>
					<span className={styles.facts}>
						<span className={styles.stage} data-stage={STAGES[stage]}>
							{t("workStage", stage)}
						</span>
						{milestone === null || milestone === "" ? null : (
							<span>
								{milestone}
								{milestoneDate === null || milestoneDate === ""
									? ""
									: ` · ${t("day", milestoneDate.slice(0, 10))}`}
							</span>
						)}
					</span>
					{purpose === "" ? null : <p className={styles.quiet}>{purpose}</p>}
				</div>
				{story === undefined ? null : (
					<Button
						aria-label={t("storyFor", title)}
						data-jira-story-open=""
						disabled={!online || isBusy}
						hierarchy="secondary"
						onClick={() => onOpen(story, issues)}
					>
						{t("oneStory")}
					</Button>
				)}
				{ticket === undefined || site === null ? null : (
					<StoryTicket site={site} ticket={ticket} work={work} workstream={id} />
				)}
			</div>
			{issues.length === 0 ? null : (
				<ul className={styles.rows}>
					{issues.map((row) => (
						<IssueRow
							held={held}
							isMany
							key={row.issue.url}
							onLink={() => onLink(row)}
							onMoved={onMoved}
							onToJira={() => onOpen(row, [row])}
							row={row}
							site={site}
						/>
					))}
				</ul>
			)}
		</section>
	);
}

/** The story that a workstream has, and the way to take it off. */
function StoryTicket({
	work,
	workstream,
	site,
	ticket,
}: {
	readonly work: HeldStories;
	readonly workstream: string;
	readonly site: string;
	readonly ticket: string;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.bar} data-jira-has-story={ticket}>
			{site === "" ? (
				<strong>{ticket}</strong>
			) : (
				<a className={styles.issueLink} href={`${site}/browse/${ticket}`} rel="noreferrer noopener" target="_blank">
					{ticket}
				</a>
			)}
			<ConfirmPopover
				act={t("unlink")}
				data={{ "data-jira-unlink-ask": "" }}
				onConfirm={async (ctx) => void (await work.plain.unlink({ workstream, site, ticket }, ctx))}
				text={t("unstoryAsk", ticket)}
				title={t("unlink")}
				trigger={
					<Button aria-label={`${t("unlink")}: ${ticket}`} data-jira-unlink="" hierarchy="tertiary">
						{t("unlink")}
					</Button>
				}
			/>
		</div>
	);
}

/** The colour of a stage: that of a status of Jira. */
const STAGES = {
	idea: "new",
	planned: "new",
	parked: "new",
	dropped: "new",
	"in progress": "doing",
	merged: "done",
	released: "done",
} as const;
