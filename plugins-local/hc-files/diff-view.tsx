// The diff of one file: its name, the way to the file and to the next one, and its lines, unified and wrapped, each
// side in the colors of the file's language and with the changed words marked. The way is the review's of Pi Roam
// (`apps/roam/plugins/vcs/diff-lines.tsx`), which needs a session; a line number leads to that line of the file.

import { ButtonLink, type CodeToken, Heading } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CodeLines,
	codeLanguage,
	DescriptionIcon,
	type ShownLines,
	useCodeColors,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { memo, useCallback, useMemo, useState } from "react";
import { Counts } from "./changes-view.tsx";
import styles from "./diff-view.module.css";
import type { HeldFolder } from "./files-view.tsx";
import { useFollowed } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Against, Change, PatchRead } from "./own.ts";
import { type DiffRow, type ParsedPatch, parsePatch } from "./patch.ts";
import { filesPath } from "./route.ts";
import { Empty, HiddenContent, Shown, Warning } from "./states.tsx";
import { type Marks, wordChanges } from "./word-diff.ts";

/** The wait between two reads of the open diff. */
const EVERY_MS = 5000;

/** What `DiffView` draws; `previous` and `next` are the files beside it in the list. */
type DiffViewProps = {
	readonly address: string;
	readonly against: Against;
	readonly change: Change;
	readonly held: HeldFolder;
	readonly narrow: boolean;
	readonly next: string | undefined;
	readonly previous: string | undefined;
	readonly root: string;
};

/** The changes of one file. */
export function DiffView({ address, against, change, held, narrow, next, previous, root }: DiffViewProps) {
	const { path } = change;
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const patch = useFollowed<PatchRead>(path, EVERY_MS, (last, ctx) =>
		held.plain.patch({ root, against, path, known: last?.kind === "patch" ? last.stamp : "" }, ctx),
	);
	const to = (file: string) => linkHref(filesPath(address, { kind: "changes", against, path: file }));
	const fileHref = (line?: number) => linkHref(filesPath(address, { kind: "file", path, line }));
	return (
		<section aria-label={path} className={styles.view} data-hc-files-diff={path} data-tenant-card="">
			<header className={styles.head} data-tenant-section="">
				{narrow ? (
					<ButtonLink
						aria-label={t("allChanges")}
						hierarchy="tertiary"
						href={to("")}
						iconStart={<ArrowBackIcon />}
					/>
				) : null}
				<Heading className={styles.path} level={2} size={6}>
					{path}
					{change.previous === "" ? null : <span className={styles.was}>{t("renamedFrom", change.previous)}</span>}
				</Heading>
				<Counts additions={change.additions} deletions={change.deletions} />
				<div className={styles.steps}>
					{previous === undefined ? null : (
						<ButtonLink
							aria-label={t("previous")}
							data-hc-files-step="previous"
							hierarchy="tertiary"
							href={to(previous)}
							iconStart={<ChevronLeftIcon />}
						/>
					)}
					{next === undefined ? null : (
						<ButtonLink
							aria-label={t("next")}
							data-hc-files-step="next"
							hierarchy="tertiary"
							href={to(next)}
							iconStart={<ChevronRightIcon />}
						/>
					)}
					{change.status === "deleted" || change.hidden !== null ? null : (
						<ButtonLink
							aria-label={t("openFile")}
							data-hc-files-open=""
							hierarchy="tertiary"
							href={fileHref()}
							iconStart={<DescriptionIcon />}
						/>
					)}
				</div>
			</header>
			{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard */}
			<div className={styles.scroller} data-tenant-body="" tabIndex={0}>
				<Shown followed={patch}>
					{(read) =>
						read.kind === "hidden" ? (
							<HiddenContent why={read.why} />
						) : (
							<Lines cut={read.cut} hrefOf={fileHref} path={path} text={read.text} />
						)
					}
				</Shown>
			</div>
		</section>
	);
}

function Lines({
	text,
	path,
	cut,
	hrefOf,
}: {
	readonly text: string;
	readonly path: string;
	readonly cut: boolean;
	readonly hrefOf: (line: number) => string;
}) {
	const { t } = useMessages(messages);
	const parsed = useMemo(() => parsePatch(text), [text]);
	if (parsed.notes.some(({ kind }) => kind === "binary")) return <Empty title={t("binary")} />;
	if (parsed.rows.length === 0) return <Empty title={t("noDiff")} />;
	return (
		<>
			{cut ? <Warning>{t("cutDiff")}</Warning> : null}
			<DiffLines hrefOf={hrefOf} language={codeLanguage(path)} parsed={parsed} />
		</>
	);
}

/** No colors for `CodeLines` itself: each row takes them from its own side. */
const NO_COLORS = { from: 0, lines: [] };

const SIGNS = { same: " ", add: "+", remove: "−" } as const;

const DiffLines = memo(
	function DiffLines({
		parsed,
		language,
		hrefOf,
	}: {
		readonly parsed: ParsedPatch;
		readonly language: string | undefined;
		readonly hrefOf: (line: number) => string;
	}) {
		const { rows } = parsed;
		const { t } = useMessages(messages);
		const marks = useMemo(() => wordChanges(rows), [rows]);
		// `CodeLines` draws by index: one entry for each row, whose text is ours to draw.
		const lines = useMemo(() => new Array<string>(rows.length).fill(""), [rows]);
		const [shown, setShown] = useState<ShownLines>();
		const before = useMemo(() => parsed.old.join("\n"), [parsed]);
		const after = useMemo(() => parsed.new.join("\n"), [parsed]);
		const beforeColors = useCodeColors(before, language, sideShown(rows, "oldIndex", shown));
		const afterColors = useCodeColors(after, language, sideShown(rows, "newIndex", shown));
		// biome-ignore lint/correctness/useExhaustiveDependencies: `hrefOf` is new at each render and gives the same addresses.
		const line = useCallback(
			(index: number) => {
				const row = rows[index];
				if (row === undefined) return null;
				if (row.kind === "hunk")
					return (
						<div className={styles.hunk} data-hc-files-hunk="">
							{`@@ −${row.oldStart} +${row.newStart} @@ ${row.section}`}
						</div>
					);
				const [colors, at] = row.change === "remove" ? [beforeColors, row.oldIndex] : [afterColors, row.newIndex];
				const tokens = at === undefined ? undefined : colors.lines[at - colors.from];
				return (
					<div className={styles.row} data-change={row.change}>
						<span aria-hidden="true" className={styles.number} data-side="old">
							{row.old}
						</span>
						{row.new === undefined ? (
							<span className={styles.number} />
						) : (
							<a aria-label={t("lineOf", row.new)} className={styles.number} href={hrefOf(row.new)}>
								{row.new}
							</a>
						)}
						<span aria-hidden="true" className={styles.sign}>
							{SIGNS[row.change]}
						</span>
						<span className={styles.code}>{piecesOf(row.text, tokens, marks.get(index))}</span>
					</div>
				);
			},
			[rows, marks, beforeColors, afterColors, t],
		);
		return (
			<div className={styles.diff} data-selectable="">
				<CodeLines colors={NO_COLORS} line={line} lines={lines} onShown={setShown} />
			</div>
		);
	},
	(before, after) => before.parsed === after.parsed && before.language === after.language,
);

/** The text of a line in its colors, with the changed words marked. */
function piecesOf(text: string, tokens: readonly CodeToken[] | undefined, marks: Marks = []) {
	const pieces = [];
	let offset = 0;
	for (const token of tokens ?? [{ content: text }]) {
		const end = offset + token.content.length;
		for (let at = offset; at < end; ) {
			const mark = marks.find(([, to]) => to > at);
			const marked = mark !== undefined && mark[0] <= at;
			const until = Math.min(end, mark === undefined ? end : marked ? mark[1] : mark[0]);
			const Tag = marked ? "mark" : "span";
			pieces.push(
				<Tag className={marked ? styles.word : undefined} key={at} style={{ color: token.color }}>
					{text.slice(at, until)}
				</Tag>,
			);
			at = until;
		}
		offset = end;
	}
	return pieces;
}

/** The lines of one side that the drawn rows `shown` hold; `undefined` while nothing is known of them. */
function sideShown(
	rows: readonly DiffRow[],
	side: "oldIndex" | "newIndex",
	shown: ShownLines | undefined,
): ShownLines | undefined {
	if (shown === undefined) return undefined;
	const held = rows
		.slice(shown.from, shown.to)
		.flatMap((row) => (row.kind === "line" && row[side] !== undefined ? [row[side]] : []));
	return { from: held[0] ?? 0, to: (held.at(-1) ?? -1) + 1 };
}
