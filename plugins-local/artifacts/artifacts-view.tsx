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
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import styles from "./artifacts-view.module.css";
import { pathTo, type Shown, useHasWalkrPage, useOnline } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import { StoredPages, WalkrSessions } from "./own.ts";
import { PageView } from "./page-view.tsx";
import { ServrList } from "./servr-list.tsx";
import { Empty, NotRead, ReadAt, Stale } from "./states.tsx";
import { WalkrList } from "./walkr-list.tsx";

const LIST = ["list"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function ArtifactsView({ focus, route }: AppProps<Shown>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null || me === undefined ? null : me.kind === "person" && me.owner ? (
				<OwnersView route={route} />
			) : (
				<NotAvailable />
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
			return <ListShown archived={shown.kind === "archive"} route={route} />;
		case "page":
			return (
				<Container className={styles.page} data-artifacts="page">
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

/** servr's page with the stored pages. It fills the box that shows it and scrolls in it, as in a window of its own. */
function ListShown({ archived, route }: { readonly archived: boolean; readonly route: AppProps<Shown>["route"] }) {
	const hold = useHeld(StoredPages, {}, LIST);
	const online = useOnline();
	const alone = !useHasWalkrPage();
	const { t } = useMessages(messages);
	const list = hold.kind === "ready" ? hold.held.data.list : undefined;
	if (hold.kind !== "ready" || list?.kind !== "read")
		return (
			<Container className={styles.page} data-artifacts="pages">
				{hold.kind === "ready" && !online ? <Empty title={t("pageOffline")} /> : null}
				{hold.kind === "ready" && online && list !== undefined && list.kind !== "read" ? (
					<NotRead held={hold.held} list={list} />
				) : null}
				{hold.kind === "unavailable" ? <NotAvailable /> : null}
				{hold.kind === "failed" ? <ErrorLine text={hold.error} /> : null}
			</Container>
		);
	return (
		<div className={styles.list} data-artifacts={archived ? "archive" : "pages"}>
			{online ? null : (
				<Notice.Root data-artifacts-offline="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("offlineStore")}</Notice.Title>
				</Notice.Root>
			)}
			{online && list.failure !== null ? (
				<Stale failure={list.failure} held={hold.held} what={t("staleStore")} />
			) : null}
			<ServrList alone={alone} archived={archived} held={hold.held} list={list} route={route} />
		</div>
	);
}

/** The stored page `slug`. */
function PageShown({ slug }: { readonly slug: string }) {
	const hold = useHeld(StoredPages, {}, LIST);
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
			if (list.kind !== "read") return <NotRead held={hold.held} list={list} />;
			return <PageView held={hold.held} key={slug} slug={slug} />;
		}
	}
}

function WalkrShown() {
	const hold = useHeld(WalkrSessions, {}, LIST);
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
			if (list.kind !== "read") return <NotRead held={hold.held} list={list} />;
			return (
				<>
					<ReadAt held={hold.held} list={list} />
					<WalkrList sessions={list.sessions} />
				</>
			);
		}
	}
}
