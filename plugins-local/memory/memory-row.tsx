// One memory in a list: its name over its project, kind and time, and what a search found in it.

import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { pathTo } from "./hold.ts";
import styles from "./memory.module.css";
import { messages } from "./messages.ts";
import { placeOf } from "./path.ts";

/** The words in a file's name. */
export function titleOf(path: string): string {
	const name = placeOf(path)?.name ?? path;
	return name.replace(/_+/g, " ").trim() || name;
}

/** The project, the kind and the time of the memory at `path`. */
export function MemoryFacts({ path, modified }: { readonly path: string; readonly modified: number | null }) {
	const { t } = useMessages(messages);
	const { project = "", kind = "" } = placeOf(path) ?? {};
	return (
		<span className={styles.facts}>
			<span>{project === "" ? t("own") : project}</span>
			{kind === "" ? null : <span>{kind}</span>}
			{modified === null ? null : <time dateTime={new Date(modified).toISOString()}>{t("changed", modified)}</time>}
		</span>
	);
}

/** A panel with a list of `MemoryRow`s. */
export function MemoryRows({
	data,
	children,
}: {
	readonly data?: Readonly<Record<`data-${string}`, string>>;
	readonly children: ReactNode;
}) {
	return (
		<div className={styles.panelOfRows} data-tenant-card="">
			<ul {...data} className={styles.rows} data-tenant-list="">
				{children}
			</ul>
		</div>
	);
}

/** A row that opens its memory: with `onOpen` in place, else at the memory's own address. */
export function MemoryRow({
	path,
	modified,
	snippet,
	onOpen,
}: {
	readonly path: string;
	readonly modified: number | null;
	readonly snippet?: string;
	readonly onOpen?: ((path: string) => void) | undefined;
}) {
	const linkHref = useLinkHref();
	const content = (
		<>
			<span className={styles.title}>{titleOf(path)}</span>
			{snippet === undefined || snippet === "" ? null : <span className={styles.snippet}>{snippet}</span>}
			<MemoryFacts modified={modified} path={path} />
		</>
	);
	return (
		<li>
			{onOpen === undefined ? (
				<a className={styles.row} data-memory-row={path} href={linkHref(pathTo({ kind: "memory", path }))}>
					{content}
				</a>
			) : (
				<button className={styles.row} data-memory-row={path} onClick={() => onOpen(path)} type="button">
					{content}
				</button>
			)}
		</li>
	);
}
