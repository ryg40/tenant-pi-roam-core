// The page: the repositories, the documents of one, or one document.

import { Container } from "@earendil-works/elanor-react";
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
import styles from "./docsite.module.css";
import { DocumentView } from "./document-view.tsx";
import { type HeldDocs, useFollowed, useOwner } from "./hold.ts";
import light from "./light-page.module.css";
import { messages } from "./messages.ts";
import { Docs, type Document, formatOfName, type TreeRead } from "./own.ts";
import { RepositoryList } from "./repository-list.tsx";
import { pathTo, type Shown } from "./route.ts";
import { TreeView } from "./tree-view.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The wait between two reads of the list of documents. */
const TREE_EVERY_MS = 10_000;

/** The page. */
export function DocsView({ focus, route }: AppProps<Shown>) {
	const links = useLinks();
	const known = useMe() !== undefined;
	const owner = useOwner();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	return (
		<div className={`${light.light} ${styles.ground}`} data-servr-page="">
			{focus !== null || !known ? null : owner ? <OwnersPage shown={route.value} /> : <NotAvailable />}
		</div>
	);
}

function OwnersPage({ shown }: { readonly shown: Shown }) {
	const hold = useHeld(Docs, {}, []);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "loading") return null;
	return (
		<Container className={styles.page} data-docsite={shown.kind} data-tenant-page="">
			{shown.kind === "repositories" ? (
				<RepositoryList held={hold.held} />
			) : (
				<InRepository held={hold.held} key={shown.repository} shown={shown} />
			)}
		</Container>
	);
}

/** The documents of one repository stay read while the reader goes from one to the next. */
function InRepository({
	held,
	shown,
}: {
	readonly held: HeldDocs;
	readonly shown: Exclude<Shown, { kind: "repositories" }>;
}) {
	const { repository } = shown;
	// An HTML document has no use for the list.
	const everyMs = shown.kind === "document" && formatOfName(shown.path) === "html" ? undefined : TREE_EVERY_MS;
	const tree = useFollowed<TreeRead>(repository, everyMs, async (last, ctx) => {
		const next = await held.plain.tree({ repository }, ctx);
		return last !== undefined && next.kind === "tree" && sameTree(last, next) ? { kind: "same" } : next;
	});
	return (
		<>
			<Crumbs shown={shown} />
			{shown.kind === "tree" ? (
				<TreeView repository={repository} tree={tree} />
			) : (
				<DocumentView held={held} key={shown.path} shown={shown} tree={tree} />
			)}
		</>
	);
}

function sameTree(a: TreeRead, b: TreeRead): boolean {
	return (
		sameDocuments(a.documents, b.documents) &&
		a.operations?.repository === b.operations?.repository &&
		sameDocuments(a.operations?.documents ?? [], b.operations?.documents ?? [])
	);
}

function sameDocuments(a: readonly Document[], b: readonly Document[]): boolean {
	return (
		a.length === b.length &&
		a.every((one, at) => {
			const other = b[at];
			return (
				other !== undefined &&
				one.path === other.path &&
				one.title === other.title &&
				one.above.length === other.above.length &&
				one.above.every((name, depth) => name === other.above[depth])
			);
		})
	);
}

/** The way back: the repositories, the documents of this one, and where the reader is. */
function Crumbs({ shown }: { readonly shown: Exclude<Shown, { kind: "repositories" }> }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { repository } = shown;
	return (
		<nav aria-label={t("place")} className={styles.crumbs}>
			<a data-docsite-up="" href={linkHref(pathTo({ kind: "repositories" }))}>
				{t("title")}
			</a>
			<span aria-hidden="true">/</span>
			{shown.kind === "tree" ? (
				<span aria-current="page">{repository}</span>
			) : (
				<>
					<a data-docsite-up="" href={linkHref(pathTo({ kind: "tree", repository }))}>
						{repository}
					</a>
					<span aria-hidden="true">/</span>
					<span aria-current="page">{shown.path}</span>
				</>
			)}
		</nav>
	);
}
