// The page: the state of the server and the search over the catalogue, a search's results, or one memory.

import { ButtonLink, Container, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ArrowBackIcon,
	useLinkHref,
	useLinks,
	useMessages,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import type { PageMemories, PageReads } from "./ask.ts";
import { EVERY, MemoryApp, onServr, pathTo, type Shown, useOwner } from "./hold.ts";
import light from "./light-page.module.css";
import styles from "./memory.module.css";
import { MemoryList } from "./memory-list.tsx";
import { messages } from "./messages.ts";
import { OneMemory } from "./one-memory.tsx";
import { PopOut } from "./pop-out.tsx";
import { SearchForm, SearchResults } from "./search.tsx";
import { ListNotices, NotRead, ServerLine } from "./states.tsx";
import { WithMemories } from "./with-memories.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

const READ: PageReads = ["catalogue", "server"];

/** The page. */
export function MemoryView({ focus, route }: AppProps<Shown>) {
	const links = useLinks();
	const owner = useOwner();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null ? null : (
				<>
					{owner ? <PopOut app={MemoryApp} path={onServr(route.value)} /> : null}
					<Container className={styles.page} data-memory={route.value.kind} data-tenant-page="">
						<WithMemories read={READ}>{(held) => <Page held={held} route={route} />}</WithMemories>
					</Container>
				</>
			)}
		</div>
	);
}

function Page({ held, route }: { readonly held: PageMemories; readonly route: ViewRoute<Shown> }) {
	const { t } = useMessages(messages);
	const { catalogue, server } = held.data;
	const shown = route.value;
	if (shown.kind === "memory")
		return (
			<>
				<Back />
				<OneMemory held={held} key={shown.path} path={shown.path} />
			</>
		);
	const query = shown.kind === "search" ? { text: shown.text, by: shown.by } : ({ text: "", by: "meaning" } as const);
	const key = `${query.by}/${query.text}`;
	return (
		<>
			<header className={styles.head} data-tenant-head="">
				<Heading className={styles.pageTitle} level={1} size={3}>
					{t("title")}
				</Heading>
			</header>
			<SearchForm key={key} onSearch={(next) => route.go({ kind: "search", ...next })} query={query} />
			<ServerLine held={held} server={server} />
			{shown.kind === "search" ? (
				<>
					<Back />
					<SearchResults held={held} key={key} query={query} />
				</>
			) : catalogue.kind === "read" ? (
				<>
					<ListNotices catalogue={catalogue} />
					<MemoryList catalogue={catalogue} held={held} route={route} shown={shown} />
				</>
			) : (
				<NotRead catalogue={catalogue} held={held} />
			)}
		</>
	);
}

function Back() {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	return (
		<div>
			<ButtonLink
				data-memory-back=""
				hierarchy="tertiary"
				href={linkHref(pathTo(EVERY))}
				iconStart={<ArrowBackIcon />}
			>
				{t("back")}
			</ButtonLink>
		</div>
	);
}
