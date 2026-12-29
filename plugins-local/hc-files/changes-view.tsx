// The changes: what they are compared with, the changed files, and the diff of one. On a wide page the diff is beside
// the list, the first shown file's when none is chosen; on a narrow one it takes the place of the list.

import { ButtonLink } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import styles from "./changes-view.module.css";
import { DiffView } from "./diff-view.tsx";
import type { PartProps } from "./files-view.tsx";
import { useFollowed } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Against, Change, ChangesRead } from "./own.ts";
import { filesPath } from "./route.ts";
import { Empty, Shown } from "./states.tsx";

/** The wait between two reads of the changes. */
const EVERY_MS = 5000;

const AGAINST: readonly Against[] = ["index", "head", "base"];

/** The changes of a folder. */
export function ChangesView(props: PartProps<"changes">) {
	const { t } = useMessages(messages);
	if (props.folder.repository === null) return <Empty title={t("not.no-repository")} />;
	return <Compared {...props} base={props.folder.repository.base} />;
}

function Compared(props: PartProps<"changes"> & { readonly base: string }) {
	const { address, folder, held, shown, base } = props;
	const { against, path } = shown;
	const narrow = useNarrowViewport();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const changes = useFollowed<ChangesRead>(against, EVERY_MS, (last, ctx) =>
		held.plain.changes({ root: folder.root, against, known: last?.stamp ?? "" }, ctx),
	);
	const diffOnly = narrow && path !== "";
	return (
		<div className={styles.changes} data-hc-files-changes={against} data-tenant-parts="">
			{diffOnly ? null : (
				<div className={styles.against} data-tenant-tools="">
					<nav aria-label={t("against")} className={styles.choice} data-tenant-tabs="">
						{AGAINST.map((each) => (
							<ButtonLink
								aria-current={each === against ? "page" : undefined}
								data-hc-files-against={each}
								density="compact"
								hierarchy={each === against ? "secondary" : "tertiary"}
								href={linkHref(filesPath(address, { kind: "changes", against: each, path }))}
								key={each}
							>
								{againstText(each, base, t)}
							</ButtonLink>
						))}
					</nav>
					<p className={styles.what}>{whatText(against, base, t)}</p>
				</div>
			)}
			<Shown followed={changes}>
				{(read) => <Split {...props} changes={read} diffOnly={diffOnly} narrow={narrow} />}
			</Shown>
		</div>
	);
}

function Split({
	address,
	folder,
	held,
	shown,
	changes: { files, cut },
	diffOnly,
	narrow,
}: PartProps<"changes"> & {
	readonly changes: ChangesRead;
	readonly diffOnly: boolean;
	readonly narrow: boolean;
}) {
	const { against, path } = shown;
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const chosen = files.findIndex((file) => (path === "" ? file.hidden === null : file.path === path));
	const at = path !== "" ? chosen : narrow ? -1 : Math.max(0, chosen);
	const open = files[at];
	if (files.length === 0 && path === "") return <Empty title={t("noChanges")} />;
	return (
		<div className={styles.split} data-tenant-parts="">
			{diffOnly ? null : (
				<div className={styles.side} data-tenant-parts="">
					<div className={styles.list} data-tenant-card="">
						<Totals files={files} />
						<ul aria-label={t("changedFiles")} className={styles.files} data-tenant-list="">
							{files.map((file) => (
								<li key={file.path}>
									<ChangeLink address={address} against={against} file={file} open={file === open} />
								</li>
							))}
						</ul>
						{cut ? <p className={styles.what}>{t("moreChanges", files.length)}</p> : null}
					</div>
				</div>
			)}
			{open === undefined ? (
				path === "" ? null : (
					<div className={styles.nothing} data-tenant-card="">
						<Empty title={t("noChanges")}>{path}</Empty>
						<ButtonLink
							hierarchy="secondary"
							href={linkHref(filesPath(address, { kind: "changes", against, path: "" }))}
						>
							{t("allChanges")}
						</ButtonLink>
					</div>
				)
			) : (
				<DiffView
					address={address}
					against={against}
					change={open}
					held={held}
					// Another file is another diff: nothing of one shows in the other.
					key={`${against} ${open.path}`}
					narrow={narrow}
					next={files[at + 1]?.path}
					previous={files[at - 1]?.path}
					root={folder.root}
				/>
			)}
		</div>
	);
}

function Totals({ files }: { readonly files: readonly Change[] }) {
	const { t } = useMessages(messages);
	const sum = (of: "additions" | "deletions") => files.reduce((all, file) => all + file[of], 0);
	return (
		<p className={styles.totals} data-hc-files-totals="" data-tenant-section="">
			{t("totals", files.length)} <Counts additions={sum("additions")} deletions={sum("deletions")} />
		</p>
	);
}

/** The added and removed lines. */
export function Counts({ additions, deletions }: { readonly additions: number; readonly deletions: number }) {
	return (
		<span className={styles.counts}>
			{additions === 0 ? null : <span data-count="add">+{additions}</span>}
			{deletions === 0 ? null : <span data-count="remove">−{deletions}</span>}
		</span>
	);
}

function ChangeLink({
	address,
	against,
	file,
	open,
}: {
	readonly address: string;
	readonly against: Against;
	readonly file: Change;
	readonly open: boolean;
}) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const slash = file.path.lastIndexOf("/") + 1;
	return (
		<a
			aria-current={open ? "true" : undefined}
			className={styles.file}
			data-hc-files-change={file.path}
			href={linkHref(filesPath(address, { kind: "changes", against, path: file.path }))}
		>
			<span aria-label={t(`status.${file.status}`)} className={styles.status} data-status={file.status} role="img">
				{LETTERS[file.status]}
			</span>
			<span className={styles.fileName}>{file.path.slice(slash)}</span>
			<Counts additions={file.additions} deletions={file.deletions} />
			<span className={styles.folder}>
				{file.hidden === null ? file.path.slice(0, slash) : t(`hidden.${file.hidden}`)}
			</span>
		</a>
	);
}

/** The statuses as Git writes them; `?` is a file that Git does not know. */
const LETTERS: Readonly<Record<Change["status"], string>> = {
	added: "A",
	new: "?",
	modified: "M",
	deleted: "D",
	renamed: "R",
	copied: "C",
	type: "T",
	conflict: "U",
};

function againstText(against: Against, base: string, t: Words): string {
	return against === "base" ? t("against.base", base) : t(`against.${against}`);
}

function whatText(against: Against, base: string, t: Words): string {
	if (against !== "base") return t(`what.${against}`);
	return base === "" ? "" : t("what.base", base);
}
