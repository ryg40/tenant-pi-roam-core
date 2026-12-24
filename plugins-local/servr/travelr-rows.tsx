// The rows of Travelr that more than one of its views shows: a session, a workstream with its issues, an issue, a proof.

import { Link } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { travelrPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { Age, Tag } from "./states.tsx";
import styles from "./travelr.module.css";
import type { InitiativeHead, Issue, Source, Stage, Stale, TravelrSession, Workstream } from "./travelr-own.ts";

/** What proves a row, as a link when it has an address. */
export function Proof({ source }: { readonly source: Source | null }) {
	if (source === null) return null;
	return source.href === null ? <span>{source.label}</span> : <Outside href={source.href}>{source.label}</Outside>;
}

/** A link to another site: it opens beside Pi and tells the site nothing of where it was. */
export function Outside({ href, children }: { readonly href: string; readonly children: string }) {
	return (
		<Link href={href} rel="noopener noreferrer" target="_blank">
			{children}
		</Link>
	);
}

/** The name of a repository, as a link to its card. */
export function RepoLink({ name }: { readonly name: string }) {
	const linkHref = useLinkHref();
	return <Link href={linkHref(travelrPath({ kind: "repo", id: name }))}>{name}</Link>;
}

/** One coordinator session. */
export function SessionRow({ session }: { readonly session: TravelrSession }) {
	const { t } = useMessages(messages);
	const { repo, host, outcome, failed, ended, source } = session;
	return (
		<li className={styles.row} data-travelr-session="">
			<span className={styles.words}>{outcome || t(failed ? "sessionFailed" : "noOutcome")}</span>
			<span className={styles.facts}>
				<Age at={ended} />
				{repo === "" ? null : <RepoLink name={repo} />}
				<span>{host}</span>
				<Proof source={source} />
				{failed ? <Tag semantic="negative">{t("updateFailed")}</Tag> : null}
			</span>
		</li>
	);
}

/** How a stage shows: what is done is green, what stopped is grey. */
const STAGE_SEMANTIC: Readonly<Record<Stage, "positive" | "warning" | undefined>> = {
	released: "positive",
	merged: "positive",
	"in progress": "warning",
	planned: undefined,
	idea: undefined,
	parked: undefined,
	dropped: undefined,
};

/** The stages of an initiative as one bar; its words are the counts beside it. */
export function StageBar({ stages }: { readonly stages: InitiativeHead["stages"] }) {
	const { t } = useMessages(messages);
	const some = stages.filter(({ count }) => count > 0);
	return (
		<div className={styles.stages}>
			<div aria-hidden="true" className={styles.bar}>
				{some.map(({ stage, count }) => (
					<span data-stage={stage} key={stage} style={{ flexGrow: count }} />
				))}
			</div>
			<span className={styles.facts}>
				{some.map(({ stage, count }) => (
					<span key={stage}>{t("stageCount", stage, count)}</span>
				))}
			</span>
		</div>
	);
}

/** One workstream with its issues folded. `at`: the page that shows it, whose name it does not repeat. */
export function WorkstreamRow({
	work,
	at,
}: {
	readonly work: Workstream;
	readonly at: { readonly kind: "repo" | "initiative"; readonly id: string };
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const repos = at.kind === "repo" ? work.repos.filter((repo) => repo !== at.id) : work.repos;
	const stale = work.issues.filter((issue) => issue.stale !== null).length;
	return (
		<li className={styles.work} data-stage={work.stage} data-travelr-work={work.id}>
			<div className={styles.line}>
				<span className={styles.title}>{work.title}</span>
				<Tag {...semantic(STAGE_SEMANTIC[work.stage])}>{t("stage", work.stage)}</Tag>
				{work.note === null ? null : <Tag>{work.note}</Tag>}
			</div>
			{work.purpose === "" ? null : <p className={styles.words}>{work.purpose}</p>}
			<span className={styles.facts}>
				{at.kind === "repo" ? (
					<Link href={linkHref(travelrPath({ kind: "initiative", id: work.initiative }))}>
						{work.initiativeName}
					</Link>
				) : null}
				{repos.map((repo) => (
					<RepoLink key={repo} name={repo} />
				))}
			</span>
			<p className={styles.words}>
				<span className={styles.label}>{t("milestone")}</span> {work.milestone ?? t("noMilestone")}{" "}
				<Proof source={work.milestoneSource} /> <span className={styles.label}>{work.milestoneDate}</span>
			</p>
			{work.next === null ? null : (
				<p className={styles.words}>
					<span className={styles.label}>{t("next")}</span> {work.next}
				</p>
			)}
			{work.issues.length === 0 ? null : (
				<Issues issues={work.issues} title={t("issues", work.issues.length, stale)} />
			)}
		</li>
	);
}

/** `semantic` as a property, or none. */
function semantic(value: "positive" | "warning" | undefined) {
	return value === undefined ? {} : { semantic: value };
}

/** Issues behind a fold that says how many there are. */
export function Issues({ issues, title }: { readonly issues: readonly Issue[]; readonly title: string }) {
	return (
		<details className={styles.fold}>
			<summary>{title}</summary>
			<ul className={styles.rows}>
				{issues.map((issue) => (
					<IssueRow issue={issue} key={`${issue.repo} ${issue.number}`} repo={false} />
				))}
			</ul>
		</details>
	);
}

/** One issue. `repo`: with its repository, where the page does not name it. */
export function IssueRow({ issue, repo }: { readonly issue: Issue; readonly repo: boolean }) {
	const { t } = useMessages(messages);
	const name = `#${issue.number}`;
	return (
		<li className={styles.row} data-travelr-issue="">
			<span className={styles.words}>
				{issue.href === null ? name : <Outside href={issue.href}>{name}</Outside>} {issue.title}
			</span>
			<span className={styles.facts}>
				{repo && issue.repo !== "" ? <RepoLink name={issue.repo} /> : null}
				<span>{t(issue.open ? "issueOpen" : "issueClosed")}</span>
				{issue.updated === "" ? null : <span>{t("changed", issue.updated)}</span>}
				{issue.comments === 0 ? null : <span>{t("comments", issue.comments)}</span>}
				{issue.labels.length === 0 ? null : <span>{issue.labels.join(", ")}</span>}
				{issue.proposed ? <Tag>{t("proposedLink")}</Tag> : null}
				{issue.stale === null ? null : (
					<Tag semantic="warning">{t("stale", issue.stale.kind, issue.stale.days)}</Tag>
				)}
			</span>
			{issue.stale === null ? null : <StaleWhy stale={issue.stale} />}
		</li>
	);
}

function StaleWhy({ stale: { detail, evidence } }: { readonly stale: Stale }) {
	if (detail === "" && evidence === null) return null;
	return (
		<span className={styles.facts}>
			<span>
				{detail} <Proof source={evidence} />
			</span>
		</span>
	);
}
