// The files: a search by name over the whole folder, and one level of it at a time.

import {
	DescriptionIcon,
	FolderIcon,
	LinkIcon,
	LockIcon,
	SearchField,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import styles from "./files-view.module.css";
import type { PartProps } from "./files-view.tsx";
import { useFollowed } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Entry, FoundRead, Hidden, ListingRead } from "./own.ts";
import { filesPath } from "./route.ts";
import { Empty, Shown } from "./states.tsx";

/** The wait between two reads of a folder. */
const EVERY_MS = 10_000;

/** How long the reader types nothing before a search starts. */
const TYPED_MS = 200;

/** The folder at the path of the page, or what a search finds in all of them. */
export function FolderView(props: PartProps<"files">) {
	const { t } = useMessages(messages);
	const [text, setText] = useState("");
	const query = useSettled(text.trim());
	return (
		<div className={styles.scroller} data-tenant-parts="">
			<div className={styles.column} data-tenant-parts="">
				<div className={styles.tools} data-tenant-tools="">
					<SearchField
						autoFocus={false}
						clearLabel={t("clear")}
						data={{ "data-hc-files-search": "" }}
						onChange={setText}
						placeholder={t("search")}
						value={text}
					/>
				</div>
				<div className={styles.panel} data-tenant-card="">
					{query === "" ? <Entries {...props} /> : <Results {...props} query={query} />}
				</div>
			</div>
		</div>
	);
}

/** `value` once it did not change for `TYPED_MS`; an empty one at once. */
function useSettled(value: string): string {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), value === "" ? 0 : TYPED_MS);
		return () => clearTimeout(timer);
	}, [value]);
	return value === "" ? "" : settled;
}

function Results({ address, folder, held, query }: PartProps<"files"> & { readonly query: string }) {
	const { t } = useMessages(messages);
	const found = useFollowed<FoundRead>(query, EVERY_MS, (_last, ctx) =>
		held.plain.search({ root: folder.root, query: query.slice(0, 200) }, ctx),
	);
	return (
		<Shown followed={found}>
			{({ files, cut }) => (
				<>
					{files.length === 0 ? <Empty title={t("noneFound")} /> : null}
					<ul className={styles.rows} data-tenant-list="">
						{files.map(({ path, hidden }) => (
							<EntryRow address={address} hidden={hidden} key={path} kind="file" path={path} shown={path} />
						))}
					</ul>
					{cut ? <p className={styles.note}>{t("moreFound")}</p> : null}
				</>
			)}
		</Shown>
	);
}

function Entries({ address, folder, held, shown }: PartProps<"files">) {
	const { path } = shown;
	const { t } = useMessages(messages);
	const listing = useFollowed<ListingRead>(path, EVERY_MS, (_last, ctx) =>
		held.plain.list({ root: folder.root, path }, ctx),
	);
	return (
		<>
			<div data-tenant-section="">
				<Crumbs address={address} path={path} root={folder.shown} />
			</div>
			<Shown followed={listing}>
				{({ entries, cut }) => (
					<>
						{entries.length === 0 ? <Empty title={t("empty")} /> : null}
						<ul aria-label={t("entries")} className={styles.rows} data-tenant-list="">
							{entries.map(({ name, kind, hidden }) => (
								<EntryRow
									address={address}
									hidden={hidden}
									key={name}
									kind={kind}
									path={path === "" ? name : `${path}/${name}`}
									shown={name}
								/>
							))}
						</ul>
						{cut ? <p className={styles.note}>{t("moreEntries", entries.length)}</p> : null}
					</>
				)}
			</Shown>
		</>
	);
}

/** The way to `path`, each folder of it a link; the last part is where the reader is. */
export function Crumbs({
	address,
	path,
	root,
}: {
	readonly address: string;
	readonly path: string;
	readonly root: string;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const parts = path === "" ? [] : path.split("/");
	const name = root.slice(root.lastIndexOf("/") + 1) || root;
	const crumbs = [
		{ name, to: "" },
		...parts.map((part, at) => ({ name: part, to: parts.slice(0, at + 1).join("/") })),
	];
	return (
		<nav aria-label={t("path")} className={styles.crumbs}>
			{crumbs.map((crumb, at) =>
				at === crumbs.length - 1 ? (
					<span aria-current="page" key={crumb.to}>
						{crumb.name}
					</span>
				) : (
					<span key={crumb.to}>
						<a href={linkHref(filesPath(address, { kind: "files", path: crumb.to }))}>{crumb.name}</a>
						<span aria-hidden="true"> / </span>
					</span>
				),
			)}
		</nav>
	);
}

/** One entry. A hidden file has its name and the reason, and no link; a hidden folder can still be looked into. */
function EntryRow({
	address,
	path,
	shown,
	kind,
	hidden,
}: {
	readonly address: string;
	readonly path: string;
	readonly shown: string;
	readonly kind: Entry["kind"];
	readonly hidden: Hidden | null;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const why = hidden === null ? "" : t(`hidden.${hidden}`);
	const content = (
		<>
			<span aria-hidden="true" className={styles.icon}>
				{kind === "folder" ? (
					<FolderIcon />
				) : hidden !== null ? (
					<LockIcon />
				) : kind === "link" ? (
					<LinkIcon />
				) : (
					<DescriptionIcon />
				)}
			</span>
			<span className={styles.path}>{shown}</span>
			<span className={styles.facts}>{[kind === "link" ? t("link") : "", why].filter(Boolean).join(" · ")}</span>
		</>
	);
	if (kind === "other" || (kind !== "folder" && hidden !== null))
		return (
			<li className={styles.entry} data-hc-files-entry={path} data-hidden={hidden ?? undefined}>
				{content}
			</li>
		);
	const to =
		kind === "folder" ? ({ kind: "files", path } as const) : ({ kind: "file", path, line: undefined } as const);
	return (
		<li>
			<a
				className={styles.entry}
				data-hc-files-entry={path}
				data-hidden={hidden ?? undefined}
				href={linkHref(filesPath(address, to))}
			>
				{content}
			</a>
		</li>
	);
}
