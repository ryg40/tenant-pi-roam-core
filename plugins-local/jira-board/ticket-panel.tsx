// The details of one ticket beside the board.

import { Button, Heading, IconButton, Skeleton, SkeletonText, Tabs } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	CloseIcon,
	ErrorLine,
	NotAvailable,
	OpenInNewIcon,
	useAction,
	useComponent,
	useLinks,
	useMessages,
	useWarmCodeColors,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useRef, useState } from "react";
import { BlocksView, safeHref } from "./blocks-view.tsx";
import { TicketPlace } from "./contract.web.ts";
import { useFieldDraft } from "./draft.ts";
import { FieldEditor } from "./field-editor.tsx";
import { HeadActions } from "./head-actions.tsx";
import { type HeldBoard, type HeldTicket, isInUse, useTicket } from "./hold.ts";
import { TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Board, Details, TicketRow, Trouble } from "./own.ts";
import { PromptButtons } from "./prompt-buttons.tsx";
import type { OpenPrompt } from "./prompts.ts";
import styles from "./ticket.module.css";
import { CommentComposer, TicketComments } from "./ticket-comments.tsx";
import { FieldLine, StatusField, TicketFields } from "./ticket-fields.tsx";
import { TicketHistory } from "./ticket-history.tsx";
import { siteSeen, useWrite } from "./use-write.ts";

const CLOSE_MS = 160;
const REDUCED_CLOSE_MS = 100;

/** The longest title that Jira takes. */
const MAX_TITLE = 255;

/** What the panel gets of the page around it. */
export type TicketPanelProps = {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly ticketKey: string;
	/** Opens another ticket of this board, or closes the panel. */
	readonly onOpen: (key: string | null) => void;
	/** Reads the ticket again, for a press. */
	readonly readAgain: (ctx: Context) => Promise<void>;
	/** Opens the sheet of a prompt. */
	readonly onPrompt: (prompt: OpenPrompt) => void;
};

/** The panel. Plays a 160 ms exit animation before calling `onOpen(null)` on close. */
export function TicketPanel({ held, board, ticketKey, onOpen, onPrompt, readAgain }: TicketPanelProps) {
	useWarmCodeColors();
	const { t } = useMessages(messages);
	const ticket = useTicket(board.id, ticketKey);
	const panelRef = useRef<HTMLElement>(null);
	const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const closeKeyRef = useRef<string | null>(null);
	const [closingKey, setClosingKey] = useState<string | null>(null);
	const closing = closingKey === ticketKey;

	useEffect(() => {
		panelRef.current?.focus({ preventScroll: true });
	}, []);

	useEffect(() => () => clearTimeout(closeTimer.current), []);

	const requestClose = useCallback(() => {
		if (closeKeyRef.current === ticketKey) return;
		clearTimeout(closeTimer.current);
		const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		closeKeyRef.current = ticketKey;
		setClosingKey(ticketKey);
		closeTimer.current = setTimeout(
			() => {
				closeTimer.current = undefined;
				if (closeKeyRef.current === ticketKey) {
					closeKeyRef.current = null;
					onOpen(null);
				}
			},
			reduced ? REDUCED_CLOSE_MS : CLOSE_MS,
		);
	}, [onOpen, ticketKey]);

	const handleOpen = useCallback(
		(key: string | null) => {
			if (key === null) {
				requestClose();
			} else {
				clearTimeout(closeTimer.current);
				closeKeyRef.current = null;
				setClosingKey(null);
				onOpen(key);
			}
		},
		[onOpen, requestClose],
	);

	return (
		<aside
			aria-label={t("ticketPanelLabel", ticketKey)}
			className={styles.panel}
			data-jira-ticket={ticketKey}
			data-state={closing ? "closing" : "open"}
			onKeyDown={(event) => {
				if (event.key === "Escape" && !event.defaultPrevented) {
					event.preventDefault();
					requestClose();
				}
			}}
			ref={panelRef}
			tabIndex={-1}
		>
			<div className={styles.panelContent} key={ticketKey}>
				<PanelState
					board={board}
					held={held}
					onOpen={handleOpen}
					onPrompt={onPrompt}
					readAgain={readAgain}
					ticket={ticket}
					ticketKey={ticketKey}
				/>
			</div>
		</aside>
	);
}

function PanelState({
	held,
	board,
	ticket,
	ticketKey,
	onOpen,
	onPrompt,
	readAgain,
}: TicketPanelProps & { readonly ticket: ReturnType<typeof useTicket> }) {
	const { t } = useMessages(messages);
	switch (ticket.kind) {
		case "loading":
			return <PanelSkeleton onClose={() => onOpen(null)} ticketKey={ticketKey} />;
		case "unavailable":
			return (
				<SimpleState onClose={() => onOpen(null)} ticketKey={ticketKey}>
					<NotAvailable />
					<p className={styles.emptyText}>{t("ticketUnavailable")}</p>
				</SimpleState>
			);
		case "failed":
			return (
				<SimpleState onClose={() => onOpen(null)} ticketKey={ticketKey}>
					<p className={styles.emptyText}>{t("ticketLoadFailed")}</p>
					<ErrorLine text={ticket.error} />
				</SimpleState>
			);
		case "ready": {
			const now = ticket.held.data.now;
			switch (now.kind) {
				case "reading":
					return <PanelSkeleton onClose={() => onOpen(null)} ticketKey={ticketKey} />;
				case "failed":
					return (
						<FailedTicket
							onClose={() => onOpen(null)}
							ticket={ticket.held}
							ticketKey={ticketKey}
							trouble={now.trouble}
						/>
					);
				case "ticket":
					// With another Jira it begins again: an open menu or a choice of ways belongs to the ticket of before.
					return (
						<TicketBody
							board={board}
							details={now.details}
							held={held}
							key={now.site}
							onOpen={onOpen}
							onPrompt={onPrompt}
							readAgain={readAgain}
							readAt={now.at}
							ticket={ticket.held}
							trouble={now.trouble}
						/>
					);
			}
		}
	}
}

function SimpleState({
	ticketKey,
	onClose,
	children,
}: {
	readonly ticketKey: string;
	readonly onClose: () => void;
	readonly children: React.ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<>
			<header className={styles.head}>
				<div className={styles.headBar}>
					<span className={styles.monoKey}>{ticketKey}</span>
					<span className={styles.spacer} />
					<IconButton
						aria-label={t("ticketClose")}
						data-ticket-close=""
						density="compact"
						hierarchy="tertiary"
						onClick={onClose}
					>
						<CloseIcon />
					</IconButton>
				</div>
			</header>
			<div className={styles.stateBody}>{children}</div>
		</>
	);
}

function FailedTicket({
	ticket,
	ticketKey,
	trouble,
	onClose,
}: {
	readonly ticket: HeldTicket;
	readonly ticketKey: string;
	readonly trouble: Trouble;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const retry = useAction(ticket);
	return (
		<SimpleState onClose={onClose} ticketKey={ticketKey}>
			<p className={styles.emptyText} data-ticket-state={trouble.why === "gone" ? "gone" : "failed"}>
				{trouble.why === "gone" ? t("ticketNotFound") : t("trouble", trouble.why, trouble.detail)}
			</p>
			{retry.error === undefined ? null : <ErrorLine text={retry.error} />}
			<div>
				<Button
					disabled={retry.pending}
					hierarchy="secondary"
					onClick={() => void retry.run((ctx) => ticket.plain.again(ctx))}
				>
					{t("ticketRetry")}
				</Button>
			</div>
		</SimpleState>
	);
}

function PanelSkeleton({ ticketKey, onClose }: { readonly ticketKey: string; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<div aria-busy="true" className={styles.skeletonRoot} data-ticket-state="loading">
			<header className={styles.head}>
				<div className={styles.headBar}>
					<span className={styles.monoKey}>{ticketKey}</span>
					<span className={styles.spacer} />
					<IconButton
						aria-label={t("ticketClose")}
						data-ticket-close=""
						density="compact"
						hierarchy="tertiary"
						onClick={onClose}
					>
						<CloseIcon />
					</IconButton>
				</div>
				<div className={styles.titleRow}>
					<Skeleton className={styles.skeletonTitle} loading />
				</div>
				<div className={styles.stateBar}>
					<Skeleton className={styles.skeletonStatus} loading />
					<Skeleton className={styles.skeletonButton} loading />
				</div>
			</header>
			<div className={styles.scrollBody}>
				<div className={styles.skeletonFields}>
					{[0, 1, 2, 3, 4, 5].map((index) => (
						<div className={styles.skeletonFieldCell} key={index}>
							<Skeleton className={styles.skeletonLabel} loading />
							<Skeleton className={styles.skeletonValue} loading />
						</div>
					))}
				</div>
				<div className={styles.section}>
					<SkeletonText className={styles.skeletonText} lines={4} />
				</div>
			</div>
		</div>
	);
}

function TicketBody({
	held,
	board,
	ticket,
	details,
	readAt,
	trouble,
	onOpen,
	onPrompt,
	readAgain,
}: Omit<TicketPanelProps, "ticketKey"> & {
	readonly ticket: HeldTicket;
	readonly details: Details;
	readonly readAt: number;
	readonly trouble: Trouble | null;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const retry = useAction(ticket);
	const Place = useComponent(TicketPlace);
	const sessionWrite = useWrite(ticket);
	/** The person can be somewhere else when the session is there: then it does not open by itself. */
	const shown = useRef<HTMLElement>(null);
	const [copied, setCopied] = useState(false);
	const [sessionError, setSessionError] = useState<string>();
	const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(copiedTimer.current), []);
	const jiraHref = safeHref(details.href);
	const boardKeys = new Set(board.tickets.map((one) => one.key));
	const copyKey = () => {
		void navigator.clipboard?.writeText(details.ticket.key).then(
			() => {
				setCopied(true);
				clearTimeout(copiedTimer.current);
				copiedTimer.current = setTimeout(() => setCopied(false), 1500);
			},
			() => {},
		);
	};
	const handleSession = async () => {
		if (details.session !== null) {
			links.open({ kind: "workspace", workspace: details.session });
			return;
		}
		setSessionError(undefined);
		const ended = await sessionWrite.send((ctx) => ticket.plain.start({ site: siteSeen(ticket) }, ctx));
		if (ended.kind === "failed") setSessionError(ended.error);
		else if (ended.kind !== "done") setSessionError(t(ended.kind === "lost" ? "writeLost" : "writeOffline"));
		else if (isInUse(shown.current)) links.open({ kind: "workspace", workspace: ended.value.session });
	};
	const sessionWords = sessionWrite.pending
		? t("ticketStartingSession")
		: t(details.session === null ? "ticketStartSession" : "ticketOpenSession");
	return (
		<>
			<header className={styles.head} ref={shown}>
				<div className={styles.headBar}>
					<TypeMarked type={details.ticket.type} />
					<button
						aria-label={t("ticketCopyKey")}
						className={styles.keyButton}
						data-ticket-copy-key=""
						onClick={copyKey}
						title={t("ticketCopyKey")}
						type="button"
					>
						<span className={styles.monoKey}>{details.ticket.key}</span>
						{copied ? (
							<span className={styles.copiedTag}>
								<CheckIcon />
								{t("ticketCopied")}
							</span>
						) : null}
					</button>
					<span className={styles.spacer} />
					{jiraHref === undefined ? null : (
						<a
							aria-label={t("ticketOpenInJira")}
							className={styles.jiraIconLink}
							data-ticket-open-jira=""
							href={jiraHref}
							rel="noreferrer"
							target="_blank"
							title={t("ticketOpenInJira")}
						>
							<OpenInNewIcon />
						</a>
					)}
					<IconButton
						aria-label={t("ticketClose")}
						data-ticket-close=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => onOpen(null)}
					>
						<CloseIcon />
					</IconButton>
				</div>
				{trouble === null ? null : (
					<output className={styles.staleBanner} data-ticket-stale="">
						<WarningIcon />
						<span className={styles.staleText}>
							{t("ticketStale")} {t("trouble", trouble.why, trouble.detail)}
						</span>
						<Button
							density="compact"
							disabled={retry.pending}
							hierarchy="tertiary"
							onClick={() => void retry.run(readAgain)}
						>
							{t("ticketRetry")}
						</Button>
					</output>
				)}
				<div className={styles.titleRow}>
					<EditableTitle board={board} details={details} held={held} read={ticket} />
				</div>
				<div className={styles.stateBar}>
					<dl className={styles.headStatus}>
						<StatusField board={board} details={details} held={held} read={ticket} />
					</dl>
					<HeadActions
						session={{
							mark: details.session === null ? "start" : "open",
							words: sessionWords,
							pending: sessionWrite.pending,
							press: () => void handleSession(),
						}}
						ticket={ticket}
						ticketKey={details.ticket.key}
					/>
				</div>
				{sessionError === undefined ? null : (
					<p className={styles.fieldError} data-ticket-error="">
						{sessionError}
					</p>
				)}
			</header>
			<div className={styles.scrollBody} data-selectable="">
				{Place === undefined ? null : (
					<section className={styles.section} data-ticket-place="">
						<Place
							isDone={details.ticket.status.stage === "done"}
							readAgain={async (ctx) =>
								void (await Promise.all([ticket.plain.again(ctx), held.plain.again(ctx)]))
							}
							site={siteSeen(ticket)}
							status={details.ticket.status.name}
							ticketKey={details.ticket.key}
						/>
					</section>
				)}
				<PromptButtons onPrompt={onPrompt} ticketKey={details.ticket.key} />
				<section className={styles.section}>
					<TicketFields
						board={board}
						details={details}
						held={held}
						onOpen={onOpen}
						readAt={readAt}
						ticket={ticket}
					/>
				</section>
				<section className={styles.section} data-ticket-description="">
					<Heading className={styles.sectionHeading} level={3} size={6}>
						{t("ticketDescription")}
					</Heading>
					{details.description.length === 0 ? (
						<p className={styles.emptyText}>{t("ticketNoDescription")}</p>
					) : (
						<BlocksView blocks={details.description} jiraHref={jiraHref} />
					)}
				</section>
				{details.subtasks.length === 0 ? null : (
					<SubtasksSection
						boardKeys={boardKeys}
						currentHref={details.href}
						currentKey={details.ticket.key}
						onOpen={onOpen}
						subtasks={details.subtasks}
					/>
				)}
				{details.links.length === 0 ? null : (
					<LinksSection
						boardKeys={boardKeys}
						currentHref={details.href}
						currentKey={details.ticket.key}
						links={details.links}
						onOpen={onOpen}
					/>
				)}
				<section className={styles.section}>
					<Tabs.Root defaultValue="comments">
						<Tabs.List className={styles.tabsList}>
							<Tabs.Tab className={styles.tab} data-ticket-tab="comments" value="comments">
								<span>{t("ticketComments")}</span>
								<span className={styles.tabCount}>{details.comments.length}</span>
							</Tabs.Tab>
							<Tabs.Tab className={styles.tab} data-ticket-tab="history" value="history">
								<span>{t("ticketHistory")}</span>
								<span className={styles.tabCount}>{details.history.length}</span>
							</Tabs.Tab>
							<Tabs.Indicator className={styles.tabIndicator} />
						</Tabs.List>
						<Tabs.Panel className={styles.tabPanel} value="comments">
							<TicketComments comments={details.comments} jiraHref={jiraHref} />
						</Tabs.Panel>
						<Tabs.Panel className={styles.tabPanel} value="history">
							<TicketHistory history={details.history} />
						</Tabs.Panel>
					</Tabs.Root>
				</section>
			</div>
			<footer className={styles.foot}>
				<CommentComposer
					boardId={board.id}
					held={held}
					isServiceDesk={details.isServiceDesk}
					read={ticket}
					ticketKey={details.ticket.key}
				/>
			</footer>
		</>
	);
}

function EditableTitle({
	held,
	read,
	board,
	details,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly board: Board;
	readonly details: Details;
}) {
	const { t } = useMessages(messages);
	const { key, summary } = details.ticket;
	const draft = useFieldDraft(held, read, key, `${board.id}:${key}:title`, {
		value: summary,
		start: summary,
		has: (text) => text === summary,
		edit: (was, text) => {
			if (text === "" || text === was) return { kind: "same" };
			if (text.length > MAX_TITLE) return { kind: "wrong", why: t("ticketTitleLong") };
			return { kind: "summary", was, now: text };
		},
	});
	return (
		<div className={styles.titleBlock}>
			{draft.text === null ? (
				<button
					aria-label={t("ticketEditTitle")}
					className={styles.titleButton}
					data-ticket-title=""
					onClick={draft.open}
					type="button"
				>
					<Heading className={styles.title} level={2} size={5}>
						{summary}
					</Heading>
				</button>
			) : (
				<FieldEditor
					className={styles.titleInput}
					draft={draft}
					label={t("ticketTitleLabel")}
					name="title"
					now={summary}
				/>
			)}
			{draft.isSending ? (
				<span className={styles.saving} data-ticket-saving="">
					{t("ticketSaving")}
				</span>
			) : null}
			{draft.why === undefined ? null : (
				<p className={styles.fieldError} data-ticket-error="">
					{draft.why}
				</p>
			)}
			<FieldLine saving={draft.isSending} taken={draft.taken} />
		</div>
	);
}

function SubtasksSection({
	subtasks,
	boardKeys,
	currentHref,
	currentKey,
	onOpen,
}: {
	readonly subtasks: readonly TicketRow[];
	readonly boardKeys: ReadonlySet<string>;
	readonly currentHref: string;
	readonly currentKey: string;
	readonly onOpen: (key: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const done = subtasks.filter((one) => one.status.stage === "done").length;
	const ratio = subtasks.length === 0 ? 0 : Math.round((done / subtasks.length) * 100);
	return (
		<section className={styles.section} data-ticket-subtasks="">
			<div className={styles.sectionHeaderRow}>
				<Heading className={styles.sectionHeading} level={3} size={6}>
					{t("ticketSubtasks")}
				</Heading>
				<span className={styles.progressText}>{t("ticketSubtasksProgress", done, subtasks.length)}</span>
			</div>
			<div
				aria-label={t("ticketSubtasksProgress", done, subtasks.length)}
				aria-valuemax={subtasks.length}
				aria-valuemin={0}
				aria-valuenow={done}
				className={styles.progressTrack}
				role="progressbar"
			>
				<span className={styles.progressFill} style={{ inlineSize: `${ratio}%` }} />
			</div>
			<ul className={styles.relatedList}>
				{subtasks.map((row) => (
					<li key={row.key}>
						<RelatedRow
							boardKeys={boardKeys}
							currentHref={currentHref}
							currentKey={currentKey}
							onOpen={onOpen}
							row={row}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}

function LinksSection({
	links,
	boardKeys,
	currentHref,
	currentKey,
	onOpen,
}: {
	readonly links: Details["links"];
	readonly boardKeys: ReadonlySet<string>;
	readonly currentHref: string;
	readonly currentKey: string;
	readonly onOpen: (key: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const groups = Map.groupBy(links, ({ says }) => says);
	return (
		<section className={styles.section} data-ticket-links="">
			<Heading className={styles.sectionHeading} level={3} size={6}>
				{t("ticketLinks")}
			</Heading>
			{[...groups].map(([says, entries]) => (
				<div className={styles.linkGroup} key={says}>
					<p className={styles.linkGroupLabel}>{says}</p>
					<ul className={styles.relatedList}>
						{entries.map(({ ticket }) => (
							<li key={`${says}-${ticket.key}`}>
								<RelatedRow
									boardKeys={boardKeys}
									currentHref={currentHref}
									currentKey={currentKey}
									onOpen={onOpen}
									row={ticket}
								/>
							</li>
						))}
					</ul>
				</div>
			))}
		</section>
	);
}

function RelatedRow({
	row,
	boardKeys,
	currentHref,
	currentKey,
	onOpen,
}: {
	readonly row: TicketRow;
	readonly boardKeys: ReadonlySet<string>;
	readonly currentHref: string;
	readonly currentKey: string;
	readonly onOpen: (key: string | null) => void;
}) {
	const content = (
		<>
			<TypeMarked type={row.type} />
			<span className={styles.monoKey}>{row.key}</span>
			<span className={styles.relatedSummary}>{row.summary}</span>
			<span className={styles.statusWord} data-stage={row.status.stage}>
				{row.status.name}
			</span>
		</>
	);
	if (boardKeys.has(row.key)) {
		return (
			<button className={styles.relatedRow} onClick={() => onOpen(row.key)} type="button">
				{content}
			</button>
		);
	}
	const href = siblingHref(currentHref, currentKey, row.key);
	if (href !== undefined) {
		return (
			<a className={styles.relatedRow} href={href} rel="noreferrer" target="_blank">
				{content}
			</a>
		);
	}
	return <div className={styles.relatedRowStatic}>{content}</div>;
}

function siblingHref(currentHref: string, currentKey: string, otherKey: string): string | undefined {
	const parsed = safeHref(currentHref);
	if (parsed === undefined) return undefined;
	const url = new URL(parsed);
	const encoded = `/browse/${encodeURIComponent(currentKey)}`;
	const plain = `/browse/${currentKey}`;
	const cut = url.pathname.endsWith(encoded) ? encoded.length : url.pathname.endsWith(plain) ? plain.length : 0;
	if (cut === 0) return undefined;
	return `${url.origin}${url.pathname.slice(0, -cut)}/browse/${encodeURIComponent(otherKey)}`;
}
