// Safe rendering of Jira rich-text blocks as plain React elements. Never injects HTML.

import { CopyButton, InlineCode, Link, Separator, Table } from "@earendil-works/elanor-react";
import {
	CheckIcon,
	CodeText,
	ErrorIcon,
	ImageIcon,
	InfoIcon,
	OpenInNewIcon,
	TaskAltIcon,
	useMessages,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { messages } from "./messages.ts";
import type { Block, Span } from "./own.ts";
import styles from "./ticket.module.css";

/** Renders a sequence of Jira blocks as safe, selectable elements. */
export function BlocksView({ blocks, jiraHref }: { readonly blocks: readonly Block[]; readonly jiraHref?: string }) {
	const grouped = groupBlocks(blocks);
	return (
		<div className={styles.blocks}>
			{grouped.map((entry, index) =>
				entry.kind === "list" ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: blocks carry no stable ids and are replaced as one list.
					<ListNode key={index} list={entry} />
				) : (
					// biome-ignore lint/suspicious/noArrayIndexKey: blocks carry no stable ids and are replaced as one list.
					<BlockNode block={entry.block} jiraHref={jiraHref} key={index} />
				),
			)}
		</div>
	);
}

type ListKind = "bullet" | "ordered" | "task";

type ListItemNode = {
	readonly mark: string;
	readonly spans: readonly Span[];
	readonly children: ListGroup[];
};

type ListGroup = {
	readonly kind: "list";
	readonly listKind: ListKind;
	readonly start: number;
	readonly depth: number;
	readonly items: ListItemNode[];
};

type GroupedEntry = ListGroup | { readonly kind: "block"; readonly block: Exclude<Block, { kind: "item" }> };

function listKindOf(mark: string): ListKind {
	if (mark === "[x]" || mark === "[ ]") return "task";
	if (/^\d+\.$/.test(mark)) return "ordered";
	return "bullet";
}

function listStartOf(mark: string): number {
	const match = /^(\d+)\.$/.exec(mark);
	return match === null ? 1 : Math.max(1, Number(match[1]));
}

/** Groups consecutive `item` blocks into nested bullet, ordered, or task lists by depth. */
function groupBlocks(blocks: readonly Block[]): GroupedEntry[] {
	const out: GroupedEntry[] = [];
	let stack: ListGroup[] = [];
	for (const block of blocks) {
		if (block.kind !== "item") {
			stack = [];
			out.push({ kind: "block", block });
			continue;
		}
		const depth = Math.max(0, block.depth);
		const listKind = listKindOf(block.mark);
		while (stack.length > 0 && (stack.at(-1)?.depth ?? -1) > depth) stack.pop();
		const top = stack.at(-1);
		if (top !== undefined && top.depth === depth && top.listKind === listKind) {
			top.items.push({ mark: block.mark, spans: block.spans, children: [] });
			continue;
		}
		if (top !== undefined && top.depth === depth) stack.pop();
		const group: ListGroup = {
			kind: "list",
			listKind,
			start: listStartOf(block.mark),
			depth,
			items: [{ mark: block.mark, spans: block.spans, children: [] }],
		};
		const parent = stack.at(-1);
		const lastParentItem = parent?.items.at(-1);
		if (parent !== undefined && lastParentItem !== undefined && depth > parent.depth) {
			lastParentItem.children.push(group);
		} else {
			stack = [];
			out.push(group);
		}
		stack.push(group);
	}
	return out;
}

function ListNode({ list }: { readonly list: ListGroup }) {
	const { t } = useMessages(messages);
	const items = list.items.map((item, index) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: list items come from block arrays without ids.
		<li className={list.listKind === "task" ? styles.taskItem : undefined} key={index}>
			{list.listKind === "task" ? (
				<span
					aria-label={item.mark === "[x]" ? t("ticketTaskDone") : t("ticketTaskOpen")}
					className={styles.taskBox}
					data-done={item.mark === "[x]"}
					role="img"
				>
					{item.mark === "[x]" ? <CheckIcon /> : null}
				</span>
			) : null}
			<span className={list.listKind === "task" ? styles.taskText : undefined}>
				<Spans spans={item.spans} />
			</span>
			{item.children.map((child, childIndex) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: nested lists come from block arrays without ids.
				<ListNode key={childIndex} list={child} />
			))}
		</li>
	));
	if (list.listKind === "ordered") {
		return (
			<ol className={styles.list} start={list.start}>
				{items}
			</ol>
		);
	}
	return (
		<ul
			className={list.listKind === "task" ? styles.taskList : styles.list}
			data-task-list={list.listKind === "task" ? "" : undefined}
		>
			{items}
		</ul>
	);
}

function BlockNode({
	block,
	jiraHref,
}: {
	readonly block: Exclude<Block, { kind: "item" }>;
	readonly jiraHref?: string;
}) {
	const { t } = useMessages(messages);
	switch (block.kind) {
		case "text":
			return (
				<p className={styles.paragraph} data-depth={block.depth > 0 ? Math.min(block.depth, 6) : undefined}>
					<Spans spans={block.spans} />
				</p>
			);
		case "heading":
			return <HeadingNode level={block.level} spans={block.spans} />;
		case "code": {
			const lang = block.language === "" || block.language === "text" ? undefined : block.language;
			return (
				<div className={styles.codeBlock}>
					<div className={styles.codeHead}>
						<span className={styles.codeLang}>{block.language || "text"}</span>
						<CopyButton
							aria-label={t("ticketCopyCode")}
							className={styles.codeCopy}
							copiedLabel={t("ticketCopied")}
							density="compact"
							value={block.text}
						/>
					</div>
					<pre className={styles.codePre}>
						<code>
							<CodeText code={block.text} language={lang} />
						</code>
					</pre>
				</div>
			);
		}
		case "quote":
			return (
				<blockquote className={styles.quote}>
					<Spans spans={block.spans} />
				</blockquote>
			);
		case "panel":
			return (
				<div className={styles.panelBox} data-tone={block.tone} role="note">
					<span aria-hidden="true" className={styles.panelIcon}>
						<PanelIcon tone={block.tone} />
					</span>
					<div className={styles.panelText}>
						<Spans spans={block.spans} />
					</div>
				</div>
			);
		case "table": {
			const [first, ...rest] = block.rows;
			const headRow = block.head ? first : undefined;
			const bodyRows = block.head ? rest : block.rows;
			return (
				<Table.Container className={styles.tableWrap} fade>
					<Table.Root className={styles.table}>
						{headRow === undefined ? null : (
							<Table.Head>
								<Table.Row>
									{headRow.map((cell, cellIndex) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: table cells have no ids.
										<Table.HeaderCell key={cellIndex}>
											<Spans spans={cell} />
										</Table.HeaderCell>
									))}
								</Table.Row>
							</Table.Head>
						)}
						<Table.Body>
							{bodyRows.map((row, rowIndex) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: table rows have no ids.
								<Table.Row key={rowIndex}>
									{row.map((cell, cellIndex) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: table cells have no ids.
										<Table.Cell key={cellIndex}>
											<Spans spans={cell} />
										</Table.Cell>
									))}
								</Table.Row>
							))}
						</Table.Body>
					</Table.Root>
				</Table.Container>
			);
		}
		case "rule":
			return <Separator className={styles.rule} />;
		case "media":
			return (
				<div className={styles.media} data-ticket-media="">
					<ImageIcon />
					<span className={styles.mediaName}>{block.name || t("ticketAttachment")}</span>
					{jiraHref !== undefined ? (
						<Link className={styles.mediaLink} href={jiraHref} rel="noreferrer" target="_blank">
							<span>{t("ticketOpenInJira")}</span>
							<OpenInNewIcon />
						</Link>
					) : (
						<span className={styles.mediaHint}>{t("ticketOpenInJira")}</span>
					)}
				</div>
			);
	}
}

function PanelIcon({ tone }: { readonly tone: Extract<Block, { kind: "panel" }>["tone"] }) {
	switch (tone) {
		case "warning":
			return <WarningIcon />;
		case "error":
			return <ErrorIcon />;
		case "success":
			return <TaskAltIcon />;
		case "info":
		case "note":
			return <InfoIcon />;
	}
}

function HeadingNode({ level, spans }: { readonly level: number; readonly spans: readonly Span[] }) {
	const className = styles.blockHeading;
	const children = <Spans spans={spans} />;
	switch (level) {
		case 1:
			return (
				<h1 className={className} data-level={1}>
					{children}
				</h1>
			);
		case 2:
			return (
				<h2 className={className} data-level={2}>
					{children}
				</h2>
			);
		case 3:
			return (
				<h3 className={className} data-level={3}>
					{children}
				</h3>
			);
		case 4:
			return (
				<h4 className={className} data-level={4}>
					{children}
				</h4>
			);
		case 5:
			return (
				<h5 className={className} data-level={5}>
					{children}
				</h5>
			);
		default:
			return (
				<h6 className={className} data-level={6}>
					{children}
				</h6>
			);
	}
}

function Spans({ spans }: { readonly spans: readonly Span[] }) {
	return (
		<>
			{spans.map((span, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: inline spans have no ids.
				<SpanNode key={index} span={span} />
			))}
		</>
	);
}

function SpanNode({ span }: { readonly span: Span }) {
	let node: ReactNode = span.text;
	if (span.as === "mention") node = <span className={styles.mention}>{node}</span>;
	else if (span.as === "status") node = <span className={styles.inlineStatus}>{node}</span>;
	for (const mark of span.marks) {
		switch (mark) {
			case "strong":
				node = <strong>{node}</strong>;
				break;
			case "em":
				node = <em>{node}</em>;
				break;
			case "code":
				node = <InlineCode variant="soft">{node}</InlineCode>;
				break;
			case "strike":
				node = <s>{node}</s>;
				break;
			case "underline":
				node = <u>{node}</u>;
				break;
		}
	}
	const href = safeHref(span.href);
	if (href !== undefined) {
		return (
			<Link href={href} rel="noreferrer" target="_blank">
				{node}
			</Link>
		);
	}
	return node;
}

/** Allows only `http:` and `https:` URLs from Jira data. */
export function safeHref(href: string): string | undefined {
	if (href === "") return undefined;
	const parsed = URL.parse(href);
	if (parsed === null || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) return undefined;
	return parsed.href;
}
