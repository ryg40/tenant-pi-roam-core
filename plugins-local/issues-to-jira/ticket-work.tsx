// The part "In the repository" in the panel of a ticket of the Jira board: the issues and the documents of the ticket,
// whether they say the same as the ticket, and the way to a new one.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import {
	type HeldDesk,
	type HeldIssueDesk,
	useDesk,
	useIssueDesk,
	useLinkRows,
	useOnline,
	useReading,
} from "./hold.ts";
import { IssueSheet } from "./issue-sheet.tsx";
import styles from "./jira.module.css";
import type { TicketPlaceProps } from "./jira-board.web.ts";
import { knownBy } from "./lists.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { Issue, Link } from "./own.ts";
import { isAt, shortOf } from "./proposal.ts";
import { MoveTicket, projectOf } from "./steps-view.tsx";
import { DocumentButtons, DocumentLines, DocumentState, useDocuments } from "./ticket-documents.tsx";
import work from "./ticket-work.module.css";

/** The part, for an owner once all is here. */
export function TicketWork(props: TicketPlaceProps) {
	const desk = useDesk();
	const issueDesk = useIssueDesk();
	const pairs = useLinkRows();
	if (desk.kind === "failed") return <ErrorLine text={desk.error} />;
	if (issueDesk.kind === "failed") return <ErrorLine text={issueDesk.error} />;
	if (desk.kind !== "ready" || issueDesk.kind !== "ready" || pairs === undefined) return null;
	return <Work {...props} held={desk.held} issueDesk={issueDesk.held} pairs={pairs} />;
}

const SHEET = "to-issue";

function Work({
	site,
	ticketKey,
	isDone,
	readAgain,
	held,
	issueDesk,
	pairs,
}: TicketPlaceProps & {
	readonly held: HeldDesk;
	readonly issueDesk: HeldIssueDesk;
	/** The pairs of all tickets. */
	readonly pairs: readonly Link[];
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const sheet = useSheet();
	const again = useAction();
	const documents = useDocuments(ticketKey);
	const [made, setMade] = useState<Link | null>(null);
	const ofSite = pairs.filter((pair) => isAt(site, pair));
	const open = issueDesk.data.tries.rows.filter((one) => one.site === site && one.state.kind !== "ended");
	/**
	 * A ticket that moved has a new key, and what is stored has the one of then: only Jira knows that both are one. Only a
	 * move to another project changes a key.
	 */
	const others = [...new Set([...ofSite, ...open].map(({ ticket }) => ticket))]
		.filter((key) => projectOf(key) !== projectOf(ticketKey))
		.sort();
	const moved = useReading(others.length === 0 ? null : [site, ...others].join("\n"), (_fresh, ctx) =>
		knownBy(held, [], others, ctx),
	);
	const isAsking = others.length > 0 && moved.last === undefined && moved.error === undefined;
	/** Without this, an open issue under an older key can be missing in `its`. */
	const isWhole = others.length === 0 || (moved.last !== undefined && moved.error === undefined);
	const isIts = ({ ticket }: Pick<Link, "ticket">) => {
		const now = moved.last?.value.tickets.get(ticket);
		return ticket === ticketKey || (now?.kind === "ticket" && now.ticket.key === ticketKey);
	};
	const its = ofSite.filter(isIts);
	const out = open.find(isIts);
	const asked = its.length === 0 ? null : its.map(({ issue }) => issue).join("\n");
	const states = useReading(asked, (_fresh, ctx) =>
		held.plain.issuesNow({ issues: its.map(({ repository, number }) => ({ repository, number })) }, ctx),
	);
	const now = new Map(states.last?.value.map((issue) => [issue.url, issue]));
	const known = its.flatMap(({ issue }) => now.get(issue) ?? []);
	/** A press without a known end can have made an issue that is open. */
	const isFinished =
		isWhole &&
		out === undefined &&
		its.length > 0 &&
		known.length === its.length &&
		known.every(({ closed }) => closed !== null);
	const differs = isDone
		? known.some(({ closed }) => closed === null)
			? "open"
			: undefined
		: isFinished
			? "finished"
			: undefined;
	return (
		<section aria-label={t("inRepository")} className={`${look.look} ${styles.sheet} ${work.work}`} data-jira-work="">
			<h3 className={styles.sheetHeading}>{t("inRepository")}</h3>
			{its.length === 0 && !documents.all?.length ? (
				moved.error !== undefined ? null : (
					<p className={styles.quiet}>
						{t(isAsking ? "reading" : documents.all === undefined ? "noIssueYet" : "nothingYet")}
					</p>
				)
			) : (
				// Each thing in the repository that belongs to the ticket is one entry here, whatever its kind is.
				<ul className={work.things}>
					{its.map((pair) => (
						<IssueLine
							isRead={states.last !== undefined}
							key={pair.issue}
							now={now.get(pair.issue)}
							pair={pair}
						/>
					))}
					<DocumentLines documents={documents} site={site} ticketKey={ticketKey} />
				</ul>
			)}
			<ErrorLine text={moved.error} />
			{differs === undefined ? null : (
				<p className={styles.differs} data-jira-differs={differs}>
					{t("differs", differs)}
				</p>
			)}
			{differs === "finished" ? (
				<MoveTicket
					held={held}
					onMoved={() => void again.run(readAgain)}
					pair={its[0]!}
					project={projectOf(ticketKey)}
					site={site}
				/>
			) : null}
			<DocumentState
				{...{ documents, held, isDone, readAgain, site, ticketKey }}
				// Not known counts as one, also a press without a known end: the issue says whether the work is over.
				hasIssue={its.length > 0 || !isWhole || out !== undefined}
			/>
			{out === undefined ? null : (
				<p className={styles.waitLine} data-jira-issue-lost="">
					{out.state.kind === "sending" ? t("issueOut") : t("issueLost", shortOf(out.repository))}
				</p>
			)}
			<div className={styles.bar}>
				<Button
					data-jira-make-issue=""
					disabled={!online || isAsking}
					hierarchy="secondary"
					onClick={() => sheet.open(SHEET)}
				>
					{t(out !== undefined ? "lookDots" : its.length === 0 ? "makeIssue" : "anotherIssue")}
				</Button>
				<DocumentButtons {...{ documents, issueDesk, pairs, site, ticketKey }} />
			</div>
			<output className={styles.quiet} data-jira-issue-made="">
				{made === null ? null : t("issueMade", nameOf(made), made.ticket)}
			</output>
			{sheet.isOpen(SHEET) ? (
				<IssueSheet
					held={held}
					issueDesk={issueDesk}
					its={its}
					onClose={() => sheet.close()}
					onMade={(pair) => {
						setMade(pair);
						sheet.close();
					}}
					out={out}
					pairs={pairs}
					site={site}
					ticket={ticketKey}
				/>
			) : null}
		</section>
	);
}

const nameOf = ({ repository, number }: Link) => `${shortOf(repository)}#${number}`;

function IssueLine({
	pair,
	now,
	isRead,
}: {
	readonly pair: Link;
	/** The issue as its tracker has it. */
	readonly now: Issue | undefined;
	/** Whether the trackers were asked. */
	readonly isRead: boolean;
}) {
	const { t } = useMessages(messages);
	const isClosed = now !== undefined && now.closed !== null;
	return (
		<li className={work.thing} data-jira-issue={pair.number}>
			<span className={styles.facts}>
				<a className={styles.issueLink} href={pair.issue} rel="noreferrer noopener" target="_blank">
					{nameOf(pair)}
				</a>
				{now !== undefined ? (
					<span className={styles.stage} data-stage={isClosed ? "done" : "doing"}>
						{t(isClosed ? "issueClosed" : "issueOpen")}
					</span>
				) : isRead ? (
					<span>{t("stateUnknown")}</span>
				) : null}
			</span>
			<span>{now?.title ?? pair.title}</span>
		</li>
	);
}
