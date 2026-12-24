// The parts of Travelr with an address of their own: one repository, one initiative with its tree, the stale issues and
// the proposed updates.

import { ButtonLink, Heading } from "@earendil-works/elanor-react";
import { ArrowBackIcon, NotAvailable, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { travelrPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { Age, Empty, Tag, Warning } from "./states.tsx";
import styles from "./travelr.module.css";
import { RepoState } from "./travelr-overview.tsx";
import type { Initiative, Issue, Part, Proposal, Repo, Workstream } from "./travelr-own.ts";
import { IssueRow, Issues, Outside, Proof, RepoLink, SessionRow, StageBar, WorkstreamRow } from "./travelr-rows.tsx";

/** The way back to the first view. */
export function BackLink() {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	return (
		<div>
			<ButtonLink
				data-travelr-back=""
				hierarchy="tertiary"
				href={linkHref(travelrPath({ kind: "overview" }))}
				iconStart={<ArrowBackIcon />}
			>
				{t("travelr")}
			</ButtonLink>
		</div>
	);
}

/** One part. */
export function PartPage({ part }: { readonly part: Part }) {
	switch (part.kind) {
		case "none":
			return <NotAvailable />;
		case "repo":
			return <RepoPage repo={part.repo} />;
		case "initiative":
			return <InitiativePage initiative={part.initiative} />;
		case "stale":
			return <StalePage issues={part.issues} staleDays={part.staleDays} />;
		case "updates":
			return <UpdatesPage proposals={part.proposals} />;
	}
}

/** The stages of what is off the track. */
const isOff = ({ stage }: Workstream) => stage === "parked" || stage === "dropped";

function RepoPage({ repo: { head, latest, workstreams, unsortedIssues, read } }: { readonly repo: Repo }) {
	const { t } = useMessages(messages);
	const at = { kind: "repo", id: head.name } as const;
	const off = workstreams.filter(isOff);
	const stale = unsortedIssues.filter((issue) => issue.stale !== null).length;
	return (
		<article className={styles.part} data-travelr-part="repo">
			<header className={styles.summary}>
				<div className={styles.line}>
					<Heading level={1} size={3}>
						{head.name}
					</Heading>
					<RepoState repo={head} />
				</div>
				<span className={styles.facts}>
					{head.hosts.length === 0 ? null : <span>{head.hosts.join(", ")}</span>}
					<span>{t("workCount", head.workstreams)}</span>
					<span>{t("issues", head.issues, head.stale)}</span>
				</span>
				{head.next === null ? null : (
					<p className={styles.words}>
						<span className={styles.label}>{t("next")}</span> {head.next}
					</p>
				)}
			</header>
			{head.failed && latest !== null ? <Warning>{t("lastFailed", latest.outcome)}</Warning> : null}
			{head.quiet && !head.failed && head.lastSession !== null ? (
				<Warning>{t("noSessionSince", head.lastSession)}</Warning>
			) : null}
			{latest === null ? null : (
				<section className={styles.group}>
					<Heading level={2} size={5}>
						{t("lastSession")}
					</Heading>
					<ul className={styles.rows}>
						<SessionRow session={latest} />
					</ul>
				</section>
			)}
			<section className={styles.group}>
				<Heading level={2} size={5}>
					{t("workstreams")}
				</Heading>
				{workstreams.length === 0 ? <p className={styles.label}>{t("noWork")}</p> : null}
				<ul className={styles.rows}>
					{workstreams
						.filter((work) => !isOff(work))
						.map((work) => (
							<WorkstreamRow at={at} key={work.id} work={work} />
						))}
				</ul>
				{off.length === 0 ? null : (
					<details className={styles.fold}>
						<summary>{t("offTrack", off.length)}</summary>
						<ul className={styles.rows}>
							{off.map((work) => (
								<WorkstreamRow at={at} key={work.id} work={work} />
							))}
						</ul>
					</details>
				)}
			</section>
			{unsortedIssues.length === 0 ? null : (
				<section className={styles.group}>
					<Heading level={2} size={5}>
						{t("unsortedIssues")}
					</Heading>
					<Issues issues={unsortedIssues} title={t("issues", unsortedIssues.length, stale)} />
				</section>
			)}
			<IssuesRead read={read} />
		</article>
	);
}

/** How old the issues of the repository are, or why there are none. */
function IssuesRead({ read: { state, at, error, errorAt } }: { readonly read: Repo["read"] }) {
	const { t } = useMessages(messages);
	switch (state) {
		case "no-token":
		case "no-tracker":
		case "not-read":
			return <p className={styles.label}>{t("issuesNotRead", state)}</p>;
		case "error":
			return (
				<Warning>
					{t("issuesFailed", error ?? "", errorAt)} {at === null ? null : t("issuesAt", at)}
				</Warning>
			);
		case "ok":
		case null:
			return at === null ? null : (
				<p className={styles.label}>
					{t("issuesReadAgo")} <Age at={at} />
				</p>
			);
	}
}

/** The tree: the initiative, its workstreams, and their issues. */
function InitiativePage({ initiative: { head, workstreams } }: { readonly initiative: Initiative }) {
	const { t } = useMessages(messages);
	const at = { kind: "initiative", id: head.id } as const;
	return (
		<article className={styles.part} data-travelr-part="initiative">
			<header className={styles.summary}>
				<div className={styles.line}>
					<Heading level={1} size={3}>
						{head.name}
					</Heading>
					{head.state === null ? null : <Tag>{t("initiativeState", head.state)}</Tag>}
				</div>
				<p className={styles.words}>{head.goal}</p>
				<StageBar stages={head.stages} />
				<span className={styles.facts}>
					<span>{t("landed", head.landed, head.active)}</span>
					<span>{t("issues", head.issues, head.stale)}</span>
					{head.repos.map((repo) => (
						<RepoLink key={repo} name={repo} />
					))}
				</span>
			</header>
			{workstreams.length === 0 ? (
				<Empty title={t("noWork")} />
			) : (
				<div className={styles.group}>
					<ul className={styles.tree}>
						{workstreams.map((work) => (
							<WorkstreamRow at={at} key={work.id} work={work} />
						))}
					</ul>
				</div>
			)}
		</article>
	);
}

/** The order of the reasons: first what is surely done. */
const STALE_KINDS = ["merged", "drift", "inactive"] as const;

function StalePage({ issues, staleDays }: { readonly issues: readonly Issue[]; readonly staleDays: number }) {
	const { t } = useMessages(messages);
	const groups = STALE_KINDS.map((kind) => ({
		kind,
		found: issues.filter(({ stale }) => stale?.kind === kind),
	})).filter(({ found }) => found.length > 0);
	return (
		<article className={styles.part} data-travelr-part="stale">
			<header className={styles.pageHead}>
				<Heading level={1} size={3}>
					{t("staleIssues")}
				</Heading>
			</header>
			{issues.length === 0 ? <Empty title={t("noStale")} /> : null}
			{groups.map(({ kind, found }) => (
				<section className={styles.group} data-attention="true" key={kind}>
					<Heading level={2} size={5}>
						{t("staleKind", kind, found.length, staleDays)}
					</Heading>
					<ul className={styles.rows}>
						{found.map((issue, at) => (
							<IssueRow issue={issue} key={`${issue.repo} ${issue.number} ${at}`} repo={true} />
						))}
					</ul>
				</section>
			))}
		</article>
	);
}

function UpdatesPage({ proposals }: { readonly proposals: readonly Proposal[] }) {
	const { t } = useMessages(messages);
	return (
		<article className={styles.part} data-travelr-part="updates">
			<header className={styles.pageHead}>
				<Heading level={1} size={3}>
					{t("updates")}
				</Heading>
				<p className={styles.label}>{t("updatesNote")}</p>
			</header>
			{proposals.length === 0 ? (
				<Empty title={t("noUpdates")} />
			) : (
				<div className={styles.group}>
					<ul className={styles.rows}>
						{proposals.map(({ id, kind, repo, number, href, title, reason, evidence, draft }) => (
							<li className={styles.row} data-travelr-update={id} key={id}>
								<div className={styles.line}>
									<span className={styles.title}>
										{href === null ? `#${number}` : <Outside href={href}>{`#${number}`}</Outside>} {title}
									</span>
									<Tag>{t("updateKind", kind)}</Tag>
								</div>
								<span className={styles.facts}>
									{repo === "" ? null : <RepoLink name={repo} />}
									<span>{reason}</span>
									<Proof source={evidence} />
								</span>
								<p className={styles.draft}>{draft}</p>
							</li>
						))}
					</ul>
				</div>
			)}
		</article>
	);
}
