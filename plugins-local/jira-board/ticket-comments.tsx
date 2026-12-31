// Ticket comments (oldest first, last 10 shown first) and the one-line-until-focused composer at the foot.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { BlocksView } from "./blocks-view.tsx";
import { useCommentDraft } from "./draft.ts";
import type { HeldBoard, HeldTicket } from "./hold.ts";
import { PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Comment } from "./own.ts";
import { PublicNote, ReplyNotSeen } from "./public-note.tsx";
import styles from "./ticket.module.css";
import { formatRelativeTime } from "./ticket-fields.tsx";
import { siteSeen } from "./use-write.ts";

const INITIAL_COMMENTS = 10;

/** Renders a ticket's comments from oldest to newest, showing the last 10 first when longer. */
export function TicketComments({
	comments,
	jiraHref,
}: {
	readonly comments: readonly Comment[];
	readonly jiraHref?: string;
}) {
	const { t } = useMessages(messages);
	// Snapshot the IDs present on mount so only comments arriving later slide in.
	const [initialIds] = useState(() => new Set(comments.map((one) => one.id)));
	const [showAll, setShowAll] = useState(false);
	if (comments.length === 0) return <p className={styles.emptyText}>{t("ticketNoComments")}</p>;
	const hidden = showAll ? 0 : Math.max(0, comments.length - INITIAL_COMMENTS);
	const visible = hidden > 0 ? comments.slice(-INITIAL_COMMENTS) : comments;
	return (
		<div className={styles.commentsWrap}>
			{hidden > 0 ? (
				<Button
					className={styles.showOlderButton}
					data-ticket-show-comments=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => setShowAll(true)}
				>
					{t("ticketShowOlderComments", hidden)}
				</Button>
			) : null}
			<ol className={styles.commentList} data-ticket-comments="">
				{visible.map((comment) => {
					const who = comment.by?.name ?? t("ticketHistoryUnknown");
					const { label, full } = formatRelativeTime(comment.at, t);
					return (
						<li
							className={styles.commentItem}
							data-comment-new={initialIds.has(comment.id) ? undefined : ""}
							key={comment.id}
						>
							<div className={styles.commentHead}>
								<PersonMark label={who} person={comment.by} size="small" />
								<span className={styles.commentAuthor}>{who}</span>
								{comment.audience === undefined ? null : (
									<span className={styles.audience} data-comment-audience={comment.audience}>
										{t("ticketAudienceIs", comment.audience)}
									</span>
								)}
								<time className={styles.time} dateTime={new Date(comment.at).toISOString()} title={full}>
									{label}
								</time>
							</div>
							<div className={styles.commentBody}>
								<BlocksView blocks={comment.body} jiraHref={jiraHref} />
							</div>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

/**
 * Pinned comment input at the foot of the panel. One line high until focused or holding text. In a service desk project
 * the press says who reads the comment: the keys and the first button send an internal note, the second one a reply.
 */
export function CommentComposer({
	held,
	read,
	boardId,
	ticketKey,
	isServiceDesk,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly boardId: string;
	readonly ticketKey: string;
	/** Whether the customer can be the one who reads the comment. */
	readonly isServiceDesk: boolean;
}) {
	const { t } = useMessages(messages);
	const draft = useCommentDraft(held, read, ticketKey, `${boardId}:${ticketKey}:comment`);
	const { text, sent, why, type } = draft;
	const [focused, setFocused] = useState(false);
	const expanded = focused || text !== "" || why !== "" || sent !== null;
	const hintId = useId();
	const isOff = text.trim() === "" || sent !== null;
	return (
		<div
			className={styles.composer}
			data-expanded={expanded}
			data-ticket-composer=""
			onBlurCapture={(event) => {
				if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
					setFocused(false);
				}
			}}
			onFocusCapture={() => setFocused(true)}
		>
			{draft.isPublic === true ? <PublicNote site={siteSeen(read)} ticketKey={ticketKey} /> : null}
			{draft.isPublic === false ? <ReplyNotSeen site={siteSeen(read)} ticketKey={ticketKey} /> : null}
			{why === "" ? null : (
				<p className={styles.fieldError} data-ticket-error="">
					{why}
				</p>
			)}
			{sent === null ? null : (
				<p className={styles.composerSent} data-ticket-comment-sent="">
					{sent}
				</p>
			)}
			<TextArea
				aria-describedby={expanded ? hintId : undefined}
				aria-label={t("ticketCommentPlaceholder")}
				className={styles.composerInput}
				data-ticket-comment-input=""
				onKeyDown={(event) => {
					if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
						event.preventDefault();
						if (!event.repeat) draft.send("team");
					}
				}}
				onValueChange={type}
				placeholder={t("ticketCommentPlaceholder")}
				rows={expanded ? 3 : 1}
				value={text}
			/>
			{expanded ? (
				<div className={styles.composerFoot}>
					<span className={styles.composerHint} id={hintId}>
						{t(sent !== null ? "ticketSaving" : isServiceDesk ? "ticketNoteHint" : "ticketCommentHint")}
					</span>
					{/* The note comes first for the Tab key, though it stands at the end: Tab and Enter must not answer a customer. */}
					<div className={styles.composerSend}>
						<Button
							aria-label={isServiceDesk ? t("ticketSendAs", "team") : undefined}
							data-ticket-comment-send=""
							disabled={isOff}
							hierarchy="secondary"
							onClick={() => draft.send("team")}
						>
							{isServiceDesk ? t("ticketAudienceIs", "team") : t("ticketCommentSend")}
						</Button>
						{isServiceDesk ? (
							<Button
								aria-label={t("ticketSendAs", "customer")}
								data-ticket-comment-reply=""
								disabled={isOff}
								hierarchy="tertiary"
								onClick={() => draft.send("customer")}
							>
								{t("ticketAudienceIs", "customer")}
							</Button>
						) : null}
					</div>
				</div>
			) : null}
		</div>
	);
}
