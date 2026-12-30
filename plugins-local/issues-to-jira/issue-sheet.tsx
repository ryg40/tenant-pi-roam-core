// The dialog that makes an issue of a ticket: the repository with the reason for it, the words of the ticket, and one press
// for one issue. After a lost answer it only offers the look.

import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { Choice } from "./choice.tsx";
import { Frame } from "./frame.tsx";
import {
	EnteringIssue,
	freshId,
	type HeldDesk,
	type HeldIssueDesk,
	NO_ISSUE_ENTERED,
	useOnline,
	useReading,
} from "./hold.ts";
import styles from "./jira.module.css";
import { useRepositories } from "./lists.ts";
import { messages } from "./messages.ts";
import { ISSUE_TEXT_MAX, ISSUE_TITLE_MAX, type Link, type MadeIssue, type Offer, type Step, type Try } from "./own.ts";
import { isAt, proposalOf, shortOf } from "./proposal.ts";
import { isLeft, projectOf, StepLines } from "./steps-view.tsx";

type SheetProps = {
	readonly held: HeldDesk;
	readonly issueDesk: HeldIssueDesk;
	readonly site: string;
	readonly ticket: string;
	/** The pairs of all tickets, and those of this one. */
	readonly pairs: readonly Link[];
	readonly its: readonly Link[];
	/** A press for this ticket that has no end yet. */
	readonly out: Try | undefined;
	readonly onClose: () => void;
	/** The issue is there, and Jira has its link. */
	readonly onMade: (pair: Link) => void;
};

/** The dialog. */
export function IssueSheet(props: SheetProps) {
	const { held, issueDesk, site, ticket, out, onClose, onMade } = props;
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(issueDesk);
	const [, setEntering] = usePageSlot(EnteringIssue, `${site}\n${ticket}`);
	/** The answer to the last press or look. */
	const [said, setSaid] = useState<MadeIssue | null>(null);
	const run = async (work: Parameters<typeof action.run<MadeIssue>>[0]) => {
		setSaid(null);
		const result = await action.run(work);
		if (result.kind !== "done") return;
		const { value } = result;
		// These words are an issue now: the next one begins with those of the ticket.
		if (value.kind === "made") setEntering(NO_ISSUE_ENTERED);
		if (value.kind === "made" && !isLeft(value.link)) onMade(value.pair);
		else setSaid(value);
	};
	const title = t("becomesIssue", ticket);
	if (said?.kind === "made")
		return (
			<Frame data="to-issue" onClose={onClose} title={title}>
				<Unlinked {...{ held, onMade }} link={said.link} pair={said.pair} site={site} />
			</Frame>
		);
	if (out !== undefined && !(out.state.kind === "sending" && action.pending)) {
		const look = () => void run((ctx) => issueDesk.plain.look({ id: out.id }, ctx));
		const [host = ""] = out.repository.split("/");
		return (
			<Frame data="to-issue" onClose={onClose} title={title}>
				<div className={styles.sheet} data-jira-issue-state={out.state.kind}>
					{out.state.kind === "sending" ? (
						<p className={styles.waitLine}>{t("issueOut")}</p>
					) : (
						<>
							<strong className={styles.sheetHeading}>{t("notKnown")}</strong>
							<p className={styles.waitLine} role="alert">
								{t("lostIssue", host)}
							</p>
							{said?.kind === "early" ? (
								<output className={styles.quiet}>{t("issueEarly", said.until)}</output>
							) : null}
							<div className={styles.bar}>
								<Button autoFocus data-jira-look-issue="" disabled={!online || action.pending} onClick={look}>
									{t(action.pending ? "works" : "lookIn", shortOf(out.repository))}
								</Button>
							</div>
						</>
					)}
					<ErrorLine text={action.error} />
				</div>
			</Frame>
		);
	}
	return (
		<IssueForm
			{...props}
			error={action.error}
			onMake={(order) => run((ctx) => issueDesk.plain.make({ ...order, id: freshId() }, ctx))}
			pending={action.pending}
			said={said}
		/>
	);
}

type Order = Omit<Parameters<HeldIssueDesk["plain"]["make"]>[0], "id">;

function IssueForm({
	held,
	issueDesk,
	site,
	ticket,
	pairs,
	its,
	onClose,
	onMake,
	pending,
	said,
	error,
}: SheetProps & {
	readonly onMake: (order: Order) => Promise<void>;
	readonly pending: boolean;
	readonly said: MadeIssue | null;
	readonly error: string | undefined;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const [entering, setEntering] = usePageSlot(EnteringIssue, `${site}\n${ticket}`);
	const project = projectOf(ticket);
	const read = useReading(`${site}\n${ticket}`, (_fresh, ctx) => issueDesk.plain.words({ site, ticket }, ctx));
	const words = read.last?.value;
	const repositories = useRepositories(held, pairs);
	const all = repositories.last?.value;
	const asked = all === undefined || all.length === 0 ? null : all.join("\n");
	const reading = useReading(asked, (_fresh, ctx) => issueDesk.plain.offers({ repositories: [...(all ?? [])] }, ctx));
	const offers = all?.length === 0 ? [] : reading.last?.value;
	const ofProject = pairs.filter((pair) => projectOf(pair.ticket) === project && isAt(site, pair));
	const proposal = words === undefined || all === undefined ? undefined : proposalOf(words, all, ofProject);
	const isPrivate = (repository: string) =>
		offers?.some((one) => one.repository === repository && one.kind === "private") ?? false;
	const wanted = entering.repository ?? proposal?.repository ?? "";
	const repository = isPrivate(wanted) ? wanted : "";
	const title = entering.title ?? words?.title ?? "";
	const text = entering.text ?? words?.text ?? "";
	const failed = read.error ?? repositories.error ?? reading.error;
	const reason = () => {
		if (entering.repository !== null && repository !== "") return undefined;
		if (proposal === undefined) return t("notProposed");
		const name = shortOf(proposal.repository);
		return repository === "" ? t("proposedAway", proposal, name) : t("proposed", proposal, name, project);
	};
	const because = offers === undefined || words === undefined ? undefined : reason();
	const isReady = words !== undefined && repository !== "" && title.trim() !== "";
	return (
		<Frame
			actions={
				<Button
					data-jira-make-this-issue=""
					disabled={!online || pending || !isReady}
					onClick={() => void onMake({ site, ticket, repository, title, text })}
				>
					{t(pending ? "works" : "makeThisIssue")}
				</Button>
			}
			data="to-issue"
			onClose={onClose}
			title={t("becomesIssue", ticket)}
		>
			<div className={styles.sheet} data-jira-issue-state="form">
				{its.length === 0 ? null : (
					<p className={styles.waitLine} data-jira-has-issue="">
						{t(
							"hasIssue",
							ticket,
							its.map((one) => `${shortOf(one.repository)}#${one.number}, “${one.title}”`),
						)}
					</p>
				)}
				{said?.kind === "none" ? <output className={styles.waitLine}>{t("issueNone")}</output> : null}
				{offers === undefined || words === undefined ? (
					failed === undefined ? (
						<p className={styles.quiet}>{t("reading")}</p>
					) : (
						<p className={styles.problem} role="alert">
							{failed}{" "}
							<Button
								data-jira-retry=""
								hierarchy="secondary"
								onClick={() => {
									for (const one of [read, repositories, reading]) if (one.error !== undefined) one.again();
								}}
							>
								{t("retry")}
							</Button>
						</p>
					)
				) : (
					<>
						<div className={styles.field}>
							<span className={styles.editorLabel}>{t("repository")}</span>
							<Choice
								data="issue-repository"
								isOff={pending}
								items={[
									{ value: "", label: t("chooseRepository"), isOff: true },
									...offers.map((offer) => ({
										value: offer.repository,
										label: offer.repository,
										note: noteOf(offer),
										isOff: offer.kind !== "private",
									})),
								]}
								label={t("repository")}
								onPick={(next) => setEntering((now) => ({ ...now, repository: next }))}
								value={repository}
							/>
							{because === undefined ? null : (
								<p className={styles.quiet} data-jira-proposed="">
									{because}
								</p>
							)}
							<p className={styles.quiet}>
								{offers.some(({ kind }) => kind === "private")
									? repository === ""
										? t("onlyPrivate")
										: t("whoReads", repository)
									: t("noPrivate")}
							</p>
						</div>
						<div className={styles.field}>
							<span className={styles.editorLabel}>{t("issueTitle")}</span>
							<Input
								aria-label={t("issueTitle")}
								autoComplete="off"
								data-jira-issue-title=""
								disabled={pending}
								maxLength={ISSUE_TITLE_MAX}
								onValueChange={(next) => setEntering((now) => ({ ...now, title: next }))}
								value={title}
							/>
						</div>
						<div className={styles.field}>
							<span className={styles.editorLabel}>{t("issueText")}</span>
							<TextArea
								aria-label={t("issueText")}
								data-jira-issue-text=""
								disabled={pending}
								maxLength={ISSUE_TEXT_MAX}
								onChange={(event) => {
									const next = event.currentTarget.value;
									setEntering((now) => ({ ...now, text: next }));
								}}
								rows={11}
								value={text}
							/>
						</div>
						<p className={styles.quiet} data-jira-stays="">
							{t("issueStays", { ...words, labels: words.labels.length })}
						</p>
					</>
				)}
				{said?.kind === "refused" ? (
					<p className={styles.problem} data-jira-refused={said.note.why} role="alert">
						{t("noIssueMade")} {t("failure", said.note.why, said.note.detail)}
					</p>
				) : null}
				<ErrorLine text={error} />
			</div>
		</Frame>
	);

	function noteOf(offer: Offer): string {
		if (offer.kind === "unproved") return t("isUnproved", t("failure", offer.note.why, offer.note.detail));
		return t(offer.kind === "private" ? "isPrivate" : "isPublic");
	}
}

/** The issue is there, but Jira has no link to it yet. */
function Unlinked({
	held,
	site,
	pair,
	link: first,
	onMade,
}: Pick<SheetProps, "held" | "site" | "onMade"> & { readonly pair: Link; readonly link: Step }) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(held);
	const [link, setLink] = useState(first);
	const again = async () => {
		const of = { kind: "issue", issue: pair.issue } as const;
		const only = { move: false, link: true, comment: false, answers: [] };
		const result = await action.run((ctx) => held.plain.steps({ site, of, ticket: pair.ticket, ...only }, ctx));
		if (result.kind !== "done") return;
		if (isLeft(result.value.link)) setLink(result.value.link);
		else onMade(pair);
	};
	return (
		<div className={styles.sheet} data-jira-issue-state="unlinked">
			<p>{t("issueThere", `${shortOf(pair.repository)}#${pair.number}`)}</p>
			<StepLines steps={{ move: { kind: "off" }, link, comment: { kind: "off" } }} />
			<div className={styles.bar}>
				<Button autoFocus data-jira-link-again="" disabled={!online || action.pending} onClick={() => void again()}>
					{t("retry")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</div>
	);
}
