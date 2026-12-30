// The page: the issues of all repositories or of one, or the drafts.

import { Button, Container, Heading, Input } from "@earendil-works/elanor-react";
import {
	type AppProps,
	useLinks,
	useMessages,
	usePageSlot,
	useSheet,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useMemo, useState } from "react";
import { Choice } from "./choice.tsx";
import { DraftList } from "./draft-list.tsx";
import { Frame } from "./frame.tsx";
import { type HeldDesk, ListedBy, type Shown, useDraftRows, useInitiatives, useLinkRows, useReading } from "./hold.ts";
import { IssueList } from "./issue-list.tsx";
import styles from "./jira.module.css";
import { JiraState } from "./jira-state.tsx";
import { useRepositories } from "./lists.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { isRepository, type Link } from "./own.ts";
import { Empty, Read } from "./states.tsx";
import { WithDesk } from "./with-desk.tsx";
import { WorkList } from "./work-list.tsx";
import { workOf } from "./work-rows.ts";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function JiraView({ focus, route }: AppProps<Shown>) {
	const links = useLinks();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	return (
		<div className={`${look.look} ${styles.ground}`} data-jira={route.value.part}>
			<Container className={styles.page}>
				<WithDesk>{(held) => <Page held={held} route={route} />}</WithDesk>
			</Container>
		</div>
	);
}

const PARTS = ["issues", "drafts"] as const;

function Page({ held, route }: { readonly held: HeldDesk; readonly route: ViewRoute<Shown> }) {
	const { t } = useMessages(messages);
	const { part, repository } = route.value;
	const drafts = useDraftRows();
	const count = drafts?.length ?? 0;
	return (
		<>
			<header className={styles.head}>
				<Heading className={styles.pageTitle} level={1} size={3}>
					{t("title")}
				</Heading>
				<nav aria-label={t("title")} className={styles.sections}>
					{PARTS.map((one) => (
						<Button
							aria-current={one === part ? "page" : undefined}
							data-jira-part={one}
							hierarchy={one === part ? "primary" : "tertiary"}
							key={one}
							onClick={() => route.go({ part: one, repository })}
						>
							{one === "issues" ? t("issues") : count === 0 ? t("drafts") : t("draftCount", count)}
						</Button>
					))}
				</nav>
			</header>
			<JiraState held={held} />
			{part === "drafts" ? (
				drafts === undefined ? null : (
					<DraftList drafts={drafts} held={held} />
				)
			) : (
				<Issues
					held={held}
					onRepository={(next) => route.go({ part, repository: next })}
					onDrafts={() => route.go({ part: "drafts", repository })}
					repository={repository}
				/>
			)}
		</>
	);
}

const ALL = "";
/** The last choice of the drop-down opens the sheet. */
const OTHER = "\u0000other";
const SHEET = "other-place";

type PlaceProps = {
	readonly held: HeldDesk;
	readonly repository: string | null;
	readonly onRepository: (repository: string | null) => void;
	readonly onDrafts: () => void;
};

/** The issues by their repository, or by the work of Travelr where the Pi has that. */
export function Issues(props: PlaceProps) {
	const { t } = useMessages(messages);
	const [by, setBy] = usePageSlot(ListedBy);
	const pairs = useLinkRows();
	const initiatives = useInitiatives();
	const its = useMemo(() => workOf(initiatives ?? []), [initiatives]);
	if (its.length === 0) return <InPlace {...props} pairs={pairs} />;
	return (
		<>
			<nav aria-label={t("issues")} className={styles.sections}>
				{(["repository", "work"] as const).map((one) => (
					<Button
						aria-current={one === by ? "true" : undefined}
						data-jira-by={one}
						hierarchy={one === by ? "secondary" : "tertiary"}
						key={one}
						onClick={() => setBy(one)}
					>
						{t("listedBy", one)}
					</Button>
				))}
			</nav>
			{by === "repository" ? (
				<InPlace {...props} pairs={pairs} />
			) : pairs === undefined ? null : (
				<WorkList held={props.held} initiatives={its} onDrafts={props.onDrafts} pairs={pairs} />
			)}
		</>
	);
}

/** The choice of the repository, and the issues of it or of all. */
function InPlace({
	held,
	repository,
	onRepository,
	onDrafts,
	pairs,
}: PlaceProps & {
	/** `undefined`: not here yet. */
	readonly pairs: readonly Link[] | undefined;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const { last, error } = useRepositories(held, pairs ?? []);
	const all = last?.value ?? [];
	const names = repository === null || all.includes(repository) ? all : [repository, ...all];
	const other = (
		<Button data-jira-other="" onClick={() => sheet.open(SHEET)}>
			{t("other")}
		</Button>
	);
	return (
		<>
			<div className={styles.place}>
				<Choice
					data="repository"
					items={[
						{ value: ALL, label: t("allRepositories") },
						...names.map((name) => ({ value: name, label: name })),
						{ value: OTHER, label: t("other") },
					]}
					label={t("repository")}
					onPick={(next) => {
						if (next === OTHER) sheet.open(SHEET);
						else onRepository(next === ALL ? null : next);
					}}
					value={repository ?? ALL}
				/>
			</div>
			{pairs === undefined ? null : repository !== null ? (
				<IssueList held={held} key={repository} onDrafts={onDrafts} pairs={pairs} repositories={[repository]} />
			) : last === undefined ? (
				<Empty title={error ?? t("reading")} />
			) : all.length === 0 ? (
				<Empty action={other} title={t("noPlace")}>
					{t("noPlaceHow")}
				</Empty>
			) : (
				<IssueList held={held} onDrafts={onDrafts} pairs={pairs} repositories={all} />
			)}
			{sheet.isOpen(SHEET) ? <OtherPlace held={held} onClose={() => sheet.close()} onPick={onRepository} /> : null}
		</>
	);
}

/** The issues of the repository of a folder on the computer of the Pi. */
export function OfFolder({
	held,
	folder,
	onDrafts,
}: {
	readonly held: HeldDesk;
	readonly folder: string;
	readonly onDrafts: () => void;
}) {
	const { t } = useMessages(messages);
	const pairs = useLinkRows();
	const { last, error } = useReading(folder, (_fresh, ctx) => held.plain.placeOf({ folder }, ctx));
	if (last === undefined) return <Empty title={error ?? t("reading")} />;
	const place = last.value;
	if (place.kind === "none") return <Empty title={t("placeWhy", place.why)}>{folder}</Empty>;
	if (pairs === undefined) return null;
	return (
		<IssueList
			held={held}
			key={place.repository}
			onDrafts={onDrafts}
			pairs={pairs}
			repositories={[place.repository]}
		/>
	);
}

/** The sheet that takes a folder or a repository. */
function OtherPlace({
	held,
	onPick,
	onClose,
}: {
	readonly held: HeldDesk;
	readonly onPick: (repository: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [text, setText] = useState("");
	const [asked, setAsked] = useState<string | null>(null);
	const typed = text
		.trim()
		.replace(/^https:\/\//, "")
		.replace(/(?<=.)\/+$/, "");
	const isPath = typed.startsWith("/");
	return (
		<Frame data="other" onClose={onClose} title={t("otherTitle")}>
			<form
				className={styles.sheet}
				onSubmit={(event) => {
					event.preventDefault();
					if (isPath) setAsked(typed);
					else if (isRepository(typed)) {
						onPick(typed);
						onClose();
					}
				}}
			>
				<p className={styles.quiet}>{t("otherWhat")}</p>
				<div className={styles.bar}>
					<div className={styles.grow}>
						<Input
							aria-label={t("otherTitle")}
							autoComplete="off"
							autoFocus
							data-jira-place=""
							onValueChange={setText}
							value={text}
						/>
					</div>
					<Button disabled={!isPath && !isRepository(typed)} type="submit">
						{t("open")}
					</Button>
				</div>
				{asked === null ? null : (
					<PathAnswer
						held={held}
						key={asked}
						onPick={(repository) => {
							onPick(repository);
							onClose();
						}}
						path={asked}
					/>
				)}
			</form>
		</Frame>
	);
}

/** The repository of a typed path, to press, or why there is none. */
function PathAnswer({
	held,
	path,
	onPick,
}: {
	readonly held: HeldDesk;
	readonly path: string;
	readonly onPick: (repository: string) => void;
}) {
	const { t } = useMessages(messages);
	const reading = useReading(path, (_fresh, ctx) => held.plain.placeOf({ folder: path }, ctx));
	return (
		<Read reading={reading}>
			{(place) =>
				place.kind === "none" ? (
					<p className={styles.quiet}>{t("placeWhy", place.why)}</p>
				) : (
					<Button data-jira-found-place="" onClick={() => onPick(place.repository)}>
						{place.repository}
					</Button>
				)
			}
		</Read>
	);
}
