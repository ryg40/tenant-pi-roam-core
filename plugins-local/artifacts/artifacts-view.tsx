// The page: its two sections, and one stored page.

import { ButtonLink, Container, Heading } from "@earendil-works/elanor-react";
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
import { pathTo, type Shown, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { StoredPages, WalkrSessions } from "./own.ts";
import { PageList } from "./page-list.tsx";
import { PageView } from "./page-view.tsx";
import { Empty, NotRead, ReadAt } from "./states.tsx";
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
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	const shown = route.value;
	return (
		<Container className={styles.page} data-artifacts={shown.kind}>
			{shown.kind === "page" ? null : <Sections shown={shown.kind} />}
			{shown.kind === "walkr" ? (
				<WalkrShown />
			) : (
				<PagesShown slug={shown.kind === "page" ? shown.slug : undefined} />
			)}
		</Container>
	);
}

function Sections({ shown }: { readonly shown: "pages" | "walkr" }) {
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
						aria-current={kind === shown ? "page" : undefined}
						data-artifacts-section={kind}
						hierarchy={kind === shown ? "primary" : "tertiary"}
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

/** The stored pages, or the one with `slug`. */
function PagesShown({ slug }: { readonly slug: string | undefined }) {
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
			if (slug !== undefined) return <PageView held={hold.held} pages={list.pages} slug={slug} />;
			return <PageList meta={<ReadAt held={hold.held} list={list} />} pages={list.pages} />;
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
