// The documents of one repository: a tree that folds, and a search by name and title.

import {
	ChevronRightIcon,
	KeyboardArrowDownIcon,
	plugin,
	SearchField,
	useLinkHref,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import type { CSSProperties } from "react";
import styles from "./docsite.module.css";
import type { Followed } from "./hold.ts";
import { messages } from "./messages.ts";
import type { TreeRead } from "./own.ts";
import { docsitePlugin } from "./plugin.ts";
import { pathTo } from "./route.ts";
import { Empty, Read } from "./states.tsx";
import { type Folds, found, type Listed, treeRows } from "./tree-rows.ts";

/** What the reader looks for and folded in the repository that was open last: it is there again after a document. */
const Looking = plugin(docsitePlugin.name).pageSlot<{
	readonly repository: string;
	readonly query: string;
	readonly folds: Folds;
}>("looking", { initial: { repository: "", query: "", folds: {} } });

/** The documents of `repository`. */
export function TreeView({ repository, tree }: { readonly repository: string; readonly tree: Followed<TreeRead> }) {
	const { t } = useMessages(messages);
	const [slot, setLooking] = usePageSlot(Looking);
	const { query, folds } = slot.repository === repository ? slot : { query: "", folds: {} };
	return (
		<>
			<div className={styles.tools} data-tenant-tools="">
				<SearchField
					autoFocus={false}
					clearLabel={t("clear")}
					data={{ "data-docsite-search": "" }}
					onChange={(next) => setLooking({ repository, query: next, folds })}
					placeholder={t("search")}
					value={query}
				/>
			</div>
			<Read followed={tree}>
				{(read) => {
					const documents = listed(repository, read, t("operations"));
					return documents.length === 0 ? (
						<Empty title={t("noDocument")}>{t("noDocumentWhat")}</Empty>
					) : query.trim() === "" ? (
						<Rows
							documents={documents}
							folds={folds}
							onFold={(key, open) => setLooking({ repository, query, folds: { ...folds, [key]: open } })}
						/>
					) : (
						<Results documents={found(documents, query)} />
					);
				}}
			</Read>
		</>
	);
}

/** The documents of `repository`, then those of operations in a part with the name `operations`. */
function listed(repository: string, read: TreeRead, operations: string): readonly Listed[] {
	const own = read.documents.map((document) => ({ ...document, repository }));
	if (read.operations === null) return own;
	const { repository: holder, documents } = read.operations;
	return [...own, ...documents.map((one) => ({ ...one, repository: holder, above: [operations, ...one.above] }))];
}

function Rows({
	documents,
	folds,
	onFold,
}: {
	readonly documents: readonly Listed[];
	readonly folds: Folds;
	readonly onFold: (key: string, open: boolean) => void;
}) {
	return (
		<section className={styles.panel} data-tenant-card="">
			<ul className={`${styles.rows} ${styles.tree}`} data-docsite-tree="" data-tenant-list="">
				{treeRows(documents, folds).map((row) =>
					row.kind === "document" ? (
						<DocumentRow depth={row.depth} document={row.document} key={keyOf(row.document)} />
					) : (
						<li key={`folder ${row.key}`} style={depthOf(row.depth)}>
							<button
								aria-expanded={row.open}
								className={styles.folder}
								data-docsite-folder={row.name}
								onClick={() => onFold(row.key, !row.open)}
								type="button"
							>
								{row.open ? <KeyboardArrowDownIcon /> : <ChevronRightIcon />}
								<span>{row.name}</span>
								<span data-tenant-count="">{row.count}</span>
							</button>
						</li>
					),
				)}
			</ul>
		</section>
	);
}

function Results({ documents }: { readonly documents: readonly Listed[] }) {
	const { t } = useMessages(messages);
	if (documents.length === 0) return <Empty title={t("noneFound")} />;
	return (
		<section className={styles.panel} data-tenant-card="">
			<ul className={styles.rows} data-docsite-found="" data-tenant-list="">
				{documents.map((document) => (
					<DocumentRow depth={0} document={document} key={keyOf(document)} whole />
				))}
			</ul>
		</section>
	);
}

/** Two repositories can have a document at the same path. */
const keyOf = ({ repository, path }: Listed) => `${repository}\n${path}`;

/** The title of a document as the link to it, and its file name; `whole`: with its folders. */
function DocumentRow({
	document: { repository, path, title },
	depth,
	whole = false,
}: {
	readonly document: Listed;
	readonly depth: number;
	readonly whole?: boolean;
}) {
	const linkHref = useLinkHref();
	return (
		<li style={depthOf(depth)}>
			<a
				className={styles.row}
				data-docsite-document={path}
				href={linkHref(pathTo({ kind: "document", repository, path, heading: null }))}
			>
				<span>{title}</span>
				<span className={styles.facts}>
					<bdi>{whole ? path : path.slice(path.lastIndexOf("/") + 1)}</bdi>
				</span>
			</a>
		</li>
	);
}

/** The inset of a row, for the style sheet. React's type knows no property of a page's own: hence the cast. */
function depthOf(depth: number): CSSProperties {
	return { "--docsite-depth": depth } as CSSProperties;
}
