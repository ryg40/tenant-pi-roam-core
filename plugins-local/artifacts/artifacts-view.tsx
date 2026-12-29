// The page: the stored pages as servr shows them, one of them, and the Walkr sessions that wait.

import { ButtonLink, Container, Heading, Notice } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	NotAvailable,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useState } from "react";
import styles from "./artifacts-view.module.css";
import {
	ArtifactsApp,
	isKnownNonOwner,
	Looking,
	onServr,
	pathTo,
	type Shown,
	useHasWalkrPage,
	useOnline,
} from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import {
	ENTRY_SLUG_MAX,
	type ListPageData,
	type ListQuery,
	StoredList,
	StoredPageEntry,
	StoredPages,
	sameListQuery,
	WalkrSessions,
} from "./own.ts";
import { PageView } from "./page-view.tsx";
import { PopOut } from "./pop-out.tsx";
import { ServrList } from "./servr-list.tsx";
import { defaultListQuery, listQueryFromView } from "./servr-page.ts";
import { fromFragment } from "./servr-ui/artifactr-ui.js";
import { Empty, Failed, NotRead, ReadAt, Stale } from "./states.tsx";
import { WalkrList } from "./walkr-list.tsx";

const SUMMARY = ["summary"] as const;
const NO_STATE = [] as const;
const VIEW = ["view"] as const;
const ENTRY = ["entry"] as const;
const WALKR_LIST = ["list"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. Holds start in Wave 1 without waiting for `Me`; non-owners are refused by `admitOwner` and dropped on `Me`. */
export function ArtifactsView({ focus, route }: AppProps<Shown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null ? null : isKnownNonOwner(me) ? (
				<NotAvailable />
			) : (
				<>
					<PopOut app={ArtifactsApp} path={onServr(route.value)} />
					<OwnersView route={route} />
				</>
			)}
		</div>
	);
}

/** The page of an owner. */
function OwnersView({ route }: Pick<AppProps<Shown>, "route">) {
	const shown = route.value;
	switch (shown.kind) {
		case "pages":
		case "archive":
			return <ListShown archived={shown.kind === "archive"} key={shown.kind} route={route} />;
		case "page":
			return (
				<Container className={styles.page} data-artifacts="page" data-tenant-page="">
					<PageShown slug={shown.slug} />
				</Container>
			);
		case "walkr":
			return (
				<Container className={styles.page} data-artifacts="walkr">
					<WalkrHead />
					<WalkrShown />
				</Container>
			);
	}
}

function WalkrHead() {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	return (
		<header className={styles.head}>
			<Heading className={styles.pageTitle} level={1} size={3}>
				{t("title")}
			</Heading>
			<nav aria-label={t("sections")} className={styles.sections}>
				{(["pages", "walkr"] as const).map((kind) => (
					<ButtonLink
						aria-current={kind === "walkr" ? "page" : undefined}
						data-artifacts-section={kind}
						hierarchy={kind === "walkr" ? "primary" : "tertiary"}
						href={linkHref(pathTo({ kind }))}
						key={kind}
					>
						{t(kind)}
					</ButtonLink>
				))}
			</nav>
		</header>
	);
}

/** servr's page with the stored pages. Uses one `StoredList` hold keyed by typed filter fields from Wave 1 onwards. */
function ListShown({ archived, route }: { readonly archived: boolean; readonly route: AppProps<Shown>["route"] }) {
	const which = archived ? "archived" : "live";
	const [looking, setLooking] = usePageSlot(Looking);
	const [initial] = useState(() => listQueryFromView(fromFragment(looking[which], archived), archived));
	const [activeQuery, setActiveQuery] = useState<ListQuery>(() => initial ?? defaultListQuery(archived));
	const [firstPage, setFirstPage] = useState<ListPageData>();

	const hold = useHeld(StoredPages, {}, SUMMARY);
	const listHold = useHeld(StoredList, activeQuery, VIEW);
	const online = useOnline();
	const alone = !useHasWalkrPage();
	const { t } = useMessages(messages);

	const summary = hold.kind === "ready" ? hold.held.data.summary : undefined;
	const fallbackRefused =
		firstPage === undefined &&
		hold.kind === "ready" &&
		summary?.kind === "read" &&
		listHold.kind === "failed" &&
		!sameListQuery(activeQuery, defaultListQuery(archived));

	// A refused or over-limit saved filter never blocks opening the list: clear it and fall back to the default view.
	useEffect(() => {
		if (initial !== null && !fallbackRefused) return;
		setLooking((before) => (before[which] === "" ? before : { ...before, [which]: "" }));
		if (fallbackRefused) setActiveQuery(defaultListQuery(archived));
	}, [archived, fallbackRefused, initial, setLooking, which]);

	const readyPage =
		listHold.kind === "ready" && listHold.held.data.view.kind === "read" ? listHold.held.data.view.page : undefined;
	if (firstPage === undefined && readyPage !== undefined) setFirstPage(readyPage);
	const initialPage = firstPage ?? readyPage;

	if (hold.kind !== "ready" || summary?.kind !== "read" || initialPage === undefined) {
		const unavailable = hold.kind === "unavailable" || listHold.kind === "unavailable";
		const failedError =
			hold.kind === "failed"
				? hold.error
				: listHold.kind === "failed" && !fallbackRefused
					? listHold.error
					: undefined;
		return (
			<Container className={styles.page} data-artifacts="pages" data-tenant-page="">
				{hold.kind === "ready" && !online ? <Empty title={t("pageOffline")} /> : null}
				{hold.kind === "ready" && online && summary !== undefined && summary.kind !== "read" ? (
					<NotRead list={summary} target={{ kind: "pages", held: hold.held }} />
				) : null}
				{unavailable ? <NotAvailable /> : null}
				{failedError !== undefined ? <Failed text={failedError} /> : null}
			</Container>
		);
	}
	return (
		<div className={styles.list} data-artifacts={archived ? "archive" : "pages"}>
			{online ? null : (
				<Notice.Root data-artifacts-offline="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("offlineStore")}</Notice.Title>
				</Notice.Root>
			)}
			{online && summary.failure !== null ? (
				<Stale failure={summary.failure} target={{ kind: "pages", held: hold.held }} what={t("staleStore")} />
			) : null}
			<ServrList
				activeQuery={activeQuery}
				alone={alone}
				archived={archived}
				held={hold.held}
				initialPage={initialPage}
				listHold={listHold}
				onSelectQuery={setActiveQuery}
				route={route}
				summary={summary}
			/>
		</div>
	);
}

/** The stored page `slug`, holding only its single entry instead of the whole store. */
function PageShown({ slug }: { readonly slug: string }) {
	const validSlug = slug.length <= ENTRY_SLUG_MAX;
	const hold = useHeld(StoredPages, {}, NO_STATE);
	const entryHold = useHeld(StoredPageEntry, validSlug ? { slug } : undefined, ENTRY);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (hold.kind === "unavailable" || entryHold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <Failed text={hold.error} />;
	if (entryHold.kind === "failed") return <Failed text={entryHold.error} />;
	if (hold.kind !== "ready") return null;
	if (!validSlug) return <PageView held={hold.held} key={slug} nth={0} page={null} slug={slug} />;
	if (entryHold.kind !== "ready") return null;
	if (!online) return <Empty title={t("pageOffline")} />;
	const { entry } = entryHold.held.data;
	if (entry.kind !== "read") return <NotRead list={entry} target={{ kind: "pages", held: hold.held }} />;
	return (
		<PageView failure={entry.failure} held={hold.held} key={slug} nth={entry.nth} page={entry.page} slug={slug} />
	);
}

function WalkrShown() {
	const hold = useHeld(WalkrSessions, {}, WALKR_LIST);
	const online = useOnline();
	const { t } = useMessages(messages);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready": {
			if (!online) return <Empty title={t("pageOffline")} />;
			const { list } = hold.held.data;
			if (list.kind !== "read") return <NotRead list={list} target={{ kind: "walkr", held: hold.held }} />;
			return (
				<>
					<ReadAt held={hold.held} list={list} />
					<WalkrList sessions={list.sessions} />
				</>
			);
		}
	}
}
