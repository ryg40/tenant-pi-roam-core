// The issues of one or more repositories: at first what was finished lately and has no ticket yet. From here a person
// brings the chosen ones to Jira, one after the other, or makes drafts of them.

import { Button, Checkbox, Chip } from "@earendil-works/elanor-react";
import {
	CommandScope,
	ErrorLine,
	LinkIcon,
	SearchField,
	useAction,
	useCommand,
	useMessages,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useMemo, useRef, useState } from "react";
import { Choice } from "./choice.tsx";
import { NextIssue, PreviousIssue } from "./commands.ts";
import { freshId, type HeldDesk, LastTarget, type Looking, LookingFor, useProjects } from "./hold.ts";
import { isWanted, type Listed, type Row, rowsOf } from "./issue-rows.ts";
import styles from "./jira.module.css";
import { LinkSheet } from "./link-sheet.tsx";
import { type Lookup, useKnown, useLists } from "./lists.ts";
import { messages } from "./messages.ts";
import { DAYS, type Days, type DraftId, type Link } from "./own.ts";
import { Empty, Read } from "./states.tsx";
import { MoveTicket, projectOf } from "./steps-view.tsx";
import { targetOf } from "./target-choice.tsx";
import { ToJiraSheet } from "./to-jira-sheet.tsx";

type ListProps = {
	readonly held: HeldDesk;
	readonly repositories: readonly string[];
	readonly pairs: readonly Link[];
	readonly onDrafts: () => void;
};

/** The list, with what the person looks for above it. */
export function IssueList({ held, repositories, pairs, onDrafts }: ListProps) {
	const { t } = useMessages(messages);
	const [looking, setLooking] = usePageSlot(LookingFor);
	const { ticket, state, days } = looking;
	const isFirst = ticket === "none" && state === "finished";
	const set = (change: Partial<Looking>) => setLooking((now) => ({ ...now, ...change }));
	return (
		<section aria-label={t("issues")} className={styles.list} data-jira-list={repositories.length}>
			<h2 className={styles.listTitle}>{isFirst ? t("noTicketYet") : t("issues")}</h2>
			<div className={styles.filters}>
				<Choice
					data="ticket"
					items={(["none", "has", "differs", "all"] as const).map((value) => ({
						value,
						label: t("ofTicket", value),
					}))}
					label={t("ticketFilter")}
					onPick={(next) => set({ ticket: next as Looking["ticket"] })}
					value={ticket}
				/>
				<Choice
					data="state"
					items={(["finished", "open", "both"] as const).map((value) => ({ value, label: t("ofState", value) }))}
					label={t("stateFilter")}
					onPick={(next) => set({ state: next as Looking["state"] })}
					value={state}
				/>
				<Choice
					data="days"
					items={DAYS.map((value) => ({ value: String(value), label: t("lastDays", value) }))}
					label={t("daysFilter")}
					onPick={(next) => set({ days: Number(next) as Days })}
					value={String(days)}
				/>
			</div>
			<Reads
				held={held}
				key={[days, ...repositories].join("\n")}
				looking={looking}
				onDrafts={onDrafts}
				pairs={pairs}
				repositories={repositories}
				set={set}
			/>
		</section>
	);
}

const NO_LISTS: readonly Listed[] = [];

type Setting = { readonly looking: Looking; readonly set: (change: Partial<Looking>) => void };

function Reads({ held, repositories, pairs, onDrafts, looking, set }: ListProps & Setting) {
	const reading = useLists(held, repositories, looking.days);
	const lookup = useKnown(held, reading.last?.value ?? NO_LISTS, pairs);
	// One press reads the issues and what Jira has for them: a ticket can change while its issue stays the same.
	const both = {
		...reading,
		pending: reading.pending || lookup.pending,
		again: () => {
			reading.again();
			lookup.again();
		},
	};
	return <Read reading={both}>{(lists) => <Rows {...{ held, lists, lookup, looking, onDrafts, pairs, set }} />}</Read>;
}

function Rows({
	held,
	lists,
	lookup,
	pairs,
	onDrafts,
	looking,
	set,
}: Omit<ListProps, "repositories"> & Setting & { readonly lists: readonly Listed[]; readonly lookup: Lookup }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const list = useRef<HTMLUListElement>(null);
	const { known, again } = lookup;
	const rows = useMemo(() => rowsOf(lists, pairs, known), [lists, pairs, known]);
	const [forSheet, setForSheet] = useState<readonly Row[]>([]);
	const { chosen, text } = looking;
	const shown = rows.filter((row) => isWanted(row, looking));
	const free = shown.filter(({ pair }) => pair === undefined);
	// A choice that the filter hides is not chosen: what goes on is what the person sees.
	const picked = free.filter(({ issue }) => chosen.includes(issue.url));
	const pick = (urls: readonly string[], on: boolean) =>
		set({ chosen: on ? [...new Set([...chosen, ...urls])] : chosen.filter((url) => !urls.includes(url)) });
	const toJira = (some: readonly Row[]) => {
		setForSheet(some);
		sheet.open("to-jira");
	};
	const asked = rows.find(({ issue, pair }) => pair !== undefined && sheet.isOpen(`link-${issue.url}`));
	const { jira } = held.data.setup;
	return (
		<CommandScope>
			<ListKeys list={list} />
			{lists.map((one) =>
				one.error === undefined ? null : (
					<p className={styles.problem} data-jira-unread={one.repository} key={one.repository}>
						{one.repository}: {one.error}
					</p>
				),
			)}
			<LookupTrouble lookup={lookup} />
			{/* An arrow in a text field is the field's own: Enter goes to the list, and the arrows go on there. */}
			<form
				onSubmit={(event) => {
					event.preventDefault();
					focusRow(list, 1);
				}}
			>
				<SearchField
					autoFocus={false}
					clearLabel={t("clear")}
					data={{ "data-jira-filter": "" }}
					onChange={(next) => set({ text: next })}
					placeholder={t("filter")}
					value={text}
				/>
			</form>
			{/* A repository that could not be read can have issues: only its line above speaks then. */}
			{rows.length === 0 && lists.some(({ error }) => error !== undefined) ? null : shown.length === 0 ? (
				<Empty title={rows.length === 0 ? t("noIssues") : t("noMatch")} />
			) : (
				<>
					{free.length === 0 ? null : (
						// biome-ignore lint/a11y/noLabelWithoutControl: the check box inside it is its control.
						<label className={styles.check}>
							<Checkbox.Root
								checked={picked.length === free.length}
								data-jira-choose-all=""
								onCheckedChange={(on) =>
									pick(
										free.map(({ issue }) => issue.url),
										on,
									)
								}
							>
								<Checkbox.Indicator />
							</Checkbox.Root>
							{t("chooseAll", free.length)}
						</label>
					)}
					<ul className={styles.rows} ref={list}>
						{shown.map((row) => (
							<IssueRow
								chosen={chosen.includes(row.issue.url)}
								held={held}
								isMany={lists.length > 1}
								key={row.issue.url}
								onChoose={(on) => pick([row.issue.url], on)}
								onLink={() => sheet.open(`link-${row.issue.url}`)}
								onMoved={again}
								onToJira={() => toJira([row])}
								row={row}
								site={jira.kind === "ready" ? jira.site : null}
							/>
						))}
					</ul>
				</>
			)}
			{lists.some(({ cut }) => cut) ? <p className={styles.quiet}>{t("cut")}</p> : null}
			{picked.length === 0 ? null : (
				<ChosenBar
					held={held}
					onMade={() => {
						set({ chosen: [] });
						onDrafts();
					}}
					onToJira={() => toJira(picked)}
					rows={picked}
				/>
			)}
			{sheet.isOpen("to-jira") && forSheet.length > 0 ? (
				<ToJiraSheet
					chosen={forSheet}
					held={held}
					onClose={() => {
						sheet.close();
						again();
					}}
					lookup={lookup}
					onDrafts={onDrafts}
					rows={rows}
				/>
			) : null}
			{asked?.pair === undefined ? null : (
				<LinkSheet held={held} key={asked.pair.ticket} link={asked.pair} onClose={() => sheet.close()} />
			)}
		</CommandScope>
	);
}

/** Says that Jira can't tell now which issues have a ticket. */
export function LookupTrouble({ lookup: { error, pending, again } }: { readonly lookup: Lookup }) {
	const { t } = useMessages(messages);
	if (error === undefined) return null;
	return (
		<p className={styles.problem} data-jira-unknown-tickets="">
			{t("ticketsUnread")} {error}{" "}
			<Button disabled={pending} hierarchy="secondary" onClick={again}>
				{t("retry")}
			</Button>
		</p>
	);
}

/** A row that no closed initiative hides. */
const SHOWN_ROW = "[data-jira-issue]:not(details:not([open]) *)";

/** The keys that go through the list. A component of its own: it must be inside the scope. */
export function ListKeys({ list }: { readonly list: RefObject<HTMLElement | null> }) {
	useCommand(NextIssue, () => focusRow(list, 1));
	useCommand(PreviousIssue, () => focusRow(list, -1));
	return null;
}

/** Puts the focus one row down or up from the one that has it, or on the first or the last one, of those that show. */
function focusRow(list: RefObject<HTMLElement | null>, by: 1 | -1): void {
	const rows = [...(list.current?.querySelectorAll<HTMLElement>(SHOWN_ROW) ?? [])];
	const now = rows.findIndex((row) => row.contains(document.activeElement));
	const next = rows[now === -1 ? (by === 1 ? 0 : rows.length - 1) : now + by];
	next?.querySelector<HTMLElement>("[data-jira-choose], [data-jira-link], [data-jira-ticket]")?.focus();
}

const DAY_MS = 24 * 60 * 60_000;

/** One issue with its ticket. Without `onChoose` it can't be chosen for a row of tickets. */
export function IssueRow({
	held,
	row: { repository, issue, pair, there, proposed, differs },
	site,
	chosen = false,
	isMany,
	onChoose,
	onLink,
	onToJira,
	onMoved,
}: {
	readonly held: HeldDesk;
	readonly row: Row;
	/** `null`: Jira can't be used now. */
	readonly site: string | null;
	readonly chosen?: boolean;
	/** Whether the list has more than one repository, so that each row names its own. */
	readonly isMany: boolean;
	readonly onChoose?: (on: boolean) => void;
	readonly onLink: () => void;
	readonly onToJira: () => void;
	readonly onMoved: () => void;
}) {
	const { t } = useMessages(messages);
	const { number, title, url, labels, at, closed } = issue;
	return (
		<li className={styles.row} data-jira-issue={number}>
			{onChoose === undefined ? null : pair !== undefined ? (
				<span className={styles.noTick} />
			) : (
				<Checkbox.Root
					aria-label={t("choose", number, title)}
					checked={chosen}
					className={styles.tick}
					data-jira-choose=""
					onCheckedChange={onChoose}
				>
					<Checkbox.Indicator />
				</Checkbox.Root>
			)}
			<div className={styles.what}>
				<a className={styles.name} href={url} rel="noreferrer noopener" target="_blank">
					{title}
				</a>
				<span className={styles.facts}>
					<span className={styles.issueNum}>
						{isMany ? repository.slice(repository.indexOf("/") + 1) : ""}#{number}
					</span>
					{closed === null && at === 0 ? (
						<span>{t("isOpen")}</span>
					) : closed === null ? (
						<span title={t("opened", at)}>{t("openFor", Math.floor((Date.now() - at) / DAY_MS))}</span>
					) : (
						<span>{t("finishedOn", closed)}</span>
					)}
					{labels.map((label) => (
						<Chip.Root density="compact" key={label} variant="outline">
							<Chip.Label>{label}</Chip.Label>
						</Chip.Root>
					))}
					{there === undefined ? null : there.kind === "ticket" ? (
						<span className={styles.stage} data-stage={there.ticket.status.stage}>
							{there.ticket.status.name}
						</span>
					) : (
						<span data-jira-away={there.kind}>{t("away", there.kind)}</span>
					)}
					{proposed === undefined ? null : (
						<span data-jira-proposed={proposed.key}>{t("inJira", proposed.key)}</span>
					)}
				</span>
				{differs === undefined ? null : (
					<span className={styles.differs} data-jira-differs={differs}>
						{t("differs", differs)}
					</span>
				)}
				{differs === "finished" && pair !== undefined && there?.kind === "ticket" && site !== null ? (
					<MoveTicket
						held={held}
						key={pair.ticket}
						onMoved={onMoved}
						pair={pair}
						project={projectOf(there.ticket.key)}
						site={site}
					/>
				) : null}
			</div>
			{pair === undefined ? (
				<Button
					aria-label={t("ticketFor", number)}
					className={styles.rowLink}
					data-jira-ticket=""
					hierarchy="secondary"
					onClick={onToJira}
				>
					{t("ticketDots")}
				</Button>
			) : (
				<Button
					aria-label={`${pair.ticket}: ${pair.summary}`}
					className={styles.rowLink}
					data-jira-link={pair.ticket}
					hierarchy="tertiary"
					iconStart={<LinkIcon />}
					onClick={onLink}
				>
					{pair.ticket}
				</Button>
			)}
		</li>
	);
}

/** The bar at the end of the page: what to do with the chosen issues. */
function ChosenBar({
	held,
	rows,
	onMade,
	onToJira,
}: {
	readonly held: HeldDesk;
	readonly rows: readonly Row[];
	readonly onMade: () => void;
	readonly onToJira: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const projects = useProjects(held).last?.value ?? [];
	const [last] = usePageSlot(LastTarget);
	const target = targetOf(projects, last);
	// The same press once more, after an answer that got lost, makes the same drafts.
	const ids = useRef(new Map<string, DraftId>());
	const make = async () => {
		const numbers = Map.groupBy(rows, ({ repository }) => repository);
		const { kind } = await action.run(async (ctx) => {
			for (const [repository, some] of numbers) {
				const issues = some.map(({ issue: { url, number } }) => {
					const known = `${target.project} ${target.type} ${url}`;
					const id = ids.current.get(known) ?? freshId();
					ids.current.set(known, id);
					return { id, number };
				});
				await held.plain.make({ repository, ...target, issues }, ctx);
			}
		});
		if (kind !== "done") return;
		ids.current.clear();
		onMade();
	};
	return (
		<div className={styles.sticky} data-jira-chosen={rows.length}>
			<div className={styles.bar}>
				<span className={`${styles.quiet} ${styles.grow}`}>{t("chosen", rows.length)}</span>
				<Button data-jira-to-jira-open="" onClick={onToJira}>
					{t("toJira")}
				</Button>
				<Button
					data-jira-draft=""
					disabled={action.pending || rows.length > 50}
					hierarchy="tertiary"
					onClick={() => void make()}
				>
					{t("makeDrafts", rows.length)}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</div>
	);
}
