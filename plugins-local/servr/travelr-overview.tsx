// The first view of Travelr: a search over all of it, the counts, the initiatives, the repositories and the last
// sessions.

import { Button, Card, Heading, Link } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	SearchField,
	useAction,
	useLinkHref,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { travelrPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { Searched } from "./slots.ts";
import { Age, Empty, Tag } from "./states.tsx";
import styles from "./travelr.module.css";
import {
	type Found,
	type Hit,
	type InitiativeHead,
	type Overview,
	type RepoHead,
	SEARCH_MAX,
	type TravelrOverview,
	type TravelrSession,
} from "./travelr-own.ts";
import { Outside, SessionRow, StageBar } from "./travelr-rows.tsx";

type HeldTravelr = Held<typeof TravelrOverview, readonly ["read", "overview"]>;

/** The first view, or what a search found in its place. */
export function OverviewPage({ held, overview }: { readonly held: HeldTravelr; readonly overview: Overview }) {
	const { t } = useMessages(messages);
	const [text, setText] = usePageSlot(Searched);
	return (
		<>
			<SearchField
				autoFocus={false}
				clearLabel={t("clear")}
				data={{ "data-travelr-search": "" }}
				onChange={(next) => setText(next.slice(0, SEARCH_MAX))}
				placeholder={t("search")}
				value={text}
			/>
			{text.trim() === "" ? (
				<Sections held={held} overview={overview} />
			) : (
				<Results held={held} overview={overview} text={text} />
			)}
		</>
	);
}

/** How long the reader stops typing before the search goes out. */
const TYPED_MS = 200;

/** What the search for `text` found. */
function Results({
	held,
	overview,
	text,
}: {
	readonly held: HeldTravelr;
	readonly overview: Overview;
	readonly text: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [found, setFound] = useState<Found>();
	const search = useEffectEvent((looked: string) => action.overlap((ctx) => held.plain.search(looked, ctx)));
	// Also again when the data changed.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new `overview` is new data.
	useEffect(() => {
		let current = true;
		const timer = setTimeout(() => {
			void search(text).then((result) => {
				if (current && result.kind === "done") setFound(result.value);
			});
		}, TYPED_MS);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [text, overview]);
	if (action.error !== undefined) return <ErrorLine text={action.error} />;
	if (found === undefined) return <Empty title={t("searching")} />;
	if (found.total === 0) return <Empty title={t("noneFound")} />;
	return (
		<section className={styles.group} data-travelr-found={found.total}>
			<p className={styles.label}>{t("found", found.total, found.hits.length)}</p>
			<ul className={styles.rows}>
				{found.hits.map((hit, at) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: two hits can read the same, and a new search is a new list
					<HitRow hit={hit} key={at} />
				))}
			</ul>
		</section>
	);
}

function HitRow({ hit: { kind, title, of, place, href } }: { readonly hit: Hit }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const words = title || t("untitled");
	return (
		<li className={styles.row} data-travelr-hit={kind}>
			<span className={styles.words}>
				{place === null ? words : <Link href={linkHref(travelrPath(place))}>{words}</Link>}
			</span>
			<span className={styles.facts}>
				<span>{t("hit", kind)}</span>
				{of === "" ? null : <span>{of}</span>}
				{href === null ? null : <Outside href={href}>{t("source")}</Outside>}
			</span>
		</li>
	);
}

function Sections({ held, overview }: { readonly held: HeldTravelr; readonly overview: Overview }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { counts, initiatives, repos } = overview;
	return (
		<>
			<div className={styles.counts}>
				<Card
					className={styles.metric}
					description={t("failedCount", counts.failedSessions)}
					label={t("sessions")}
					value={counts.sessions}
				/>
				<Card
					className={styles.metric}
					description={t("issueCount", counts.issues)}
					label={t("workstreams")}
					value={counts.workstreams}
				/>
				<Card
					className={styles.metric}
					data-attention={counts.stale > 0 ? "true" : undefined}
					data-travelr-stale=""
					description={t("staleCount", counts.staleMerged, counts.staleQuiet, counts.staleDrift)}
					label={t("staleIssues")}
					render={linkTo(linkHref(travelrPath({ kind: "stale", id: "" })))}
					value={counts.stale}
				/>
				<Card
					className={styles.metric}
					data-attention={counts.proposals > 0 ? "true" : undefined}
					data-travelr-updates=""
					description={t("readOnly")}
					label={t("updates")}
					render={linkTo(linkHref(travelrPath({ kind: "updates", id: "" })))}
					value={counts.proposals}
				/>
			</div>
			<section className={styles.group}>
				<Heading level={2} size={5}>
					{t("initiatives")}
				</Heading>
				<ul className={styles.rows}>
					{initiatives.map((initiative) => (
						<InitiativeRow initiative={initiative} key={initiative.id} />
					))}
				</ul>
			</section>
			<section className={styles.section}>
				<Heading level={2} size={5}>
					{t("repos", repos.length)}
				</Heading>
				{repos.length === 0 ? <p className={styles.label}>{t("noRepos")}</p> : null}
				<div className={styles.cards}>
					{repos.map((repo) => (
						<RepoCard key={repo.name} repo={repo} />
					))}
				</div>
			</section>
			<Sessions held={held} overview={overview} />
		</>
	);
}

function InitiativeRow({ initiative }: { readonly initiative: InitiativeHead }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { id, name, goal, state, stages, issues, stale, latest } = initiative;
	return (
		<li className={styles.row} data-travelr-initiative={id}>
			<div className={styles.line}>
				<Link className={styles.title} href={linkHref(travelrPath({ kind: "initiative", id }))}>
					{name}
				</Link>
				{state === null ? null : <Tag>{t("initiativeState", state)}</Tag>}
			</div>
			<p className={styles.words}>{goal}</p>
			<StageBar stages={stages} />
			<span className={styles.facts}>
				<span>{t("issues", issues, stale)}</span>
				{latest === null ? null : (
					<span>
						{t("latest", latest.title)} {latest.milestone ?? ""} {latest.date}
					</span>
				)}
			</span>
		</li>
	);
}

/** The element of a card that is a link. */
function linkTo(href: string) {
	// biome-ignore lint/a11y/useAnchorContent: the card puts its content into it
	return <a href={href} />;
}

/** The card of a repository: the way to its page. */
function RepoCard({ repo }: { readonly repo: RepoHead }) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	return (
		<Card
			className={styles.card}
			data-repo-state={repo.failed ? "failed" : repo.quiet ? "quiet" : "active"}
			data-travelr-repo={repo.name}
			render={linkTo(linkHref(travelrPath({ kind: "repo", id: repo.name })))}
		>
			<span className={styles.line}>
				<span className={styles.title}>{repo.name}</span>
				<RepoState repo={repo} />
			</span>
			<span className={styles.facts}>
				<span>{t("workCount", repo.workstreams)}</span>
				<span>{t("issues", repo.issues, repo.stale)}</span>
				<Age at={repo.lastSession} />
			</span>
			{repo.next === null ? null : <span className={styles.clamp}>{repo.next}</span>}
		</Card>
	);
}

/** How a repository does: its last update failed, or nothing happened lately. */
export function RepoState({ repo }: { readonly repo: RepoHead }) {
	const { t } = useMessages(messages);
	if (repo.failed) return <Tag semantic="negative">{t("updateFailed")}</Tag>;
	return repo.quiet ? <Tag semantic="warning">{t("quiet")}</Tag> : <Tag semantic="positive">{t("active")}</Tag>;
}

/** The last sessions, and older ones on demand. */
function Sessions({ held, overview }: { readonly held: HeldTravelr; readonly overview: Overview }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [older, setOlder] = useState<readonly TravelrSession[]>([]);
	// `older` has all that showed at the last press, so one that a new session moves out of the first view stays.
	const known = new Set(overview.sessions.map(({ key }) => key));
	const shown = [...overview.sessions, ...older.filter(({ key }) => !known.has(key))];
	const last = shown.at(-1);
	const rest = overview.counts.sessions - shown.length;
	const more = () =>
		action.run(async (ctx) => {
			if (last !== undefined) setOlder([...shown, ...(await held.plain.older(last.key, ctx))]);
		});
	return (
		<section className={styles.group}>
			<Heading level={2} size={5}>
				{t("lastSessions")}
			</Heading>
			{shown.length === 0 ? <p className={styles.label}>{t("noSessionsYet")}</p> : null}
			<ul className={styles.rows}>
				{shown.map((session) => (
					<SessionRow key={session.key} session={session} />
				))}
			</ul>
			<ErrorLine text={action.error} />
			{rest > 0 ? (
				<div className={styles.foot}>
					<Button data-travelr-older="" hierarchy="secondary" onClick={() => void more()} pending={action.pending}>
						{t("older", rest)}
					</Button>
				</div>
			) : null}
		</section>
	);
}
