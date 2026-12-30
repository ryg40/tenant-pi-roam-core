// Ticket comments (oldest first, last 10 shown first) and the one-line-until-focused composer at the foot.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { BlocksView } from "./blocks-view.tsx";
import { useCommentDraft } from "./draft.ts";
import type { HeldBoard, HeldTicket } from "./hold.ts";
import { PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Comment } from "./own.ts";
import styles from "./ticket.module.css";
import { formatRelativeTime } from "./ticket-fields.tsx";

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

/** Pinned comment input at the foot of the panel. One line high until focused or holding text. */
export function CommentComposer({
	held,
	read,
	boardId,
	ticketKey,
}: {
	readonly held: HeldBoard;
	readonly read: HeldTicket;
	readonly boardId: string;
	readonly ticketKey: string;
}) {
	const { t } = useMessages(messages);
	const { text, sent, why, type, send } = useCommentDraft(held, read, ticketKey, `${boardId}:${ticketKey}:comment`);
	const [focused, setFocused] = useState(false);
	const expanded = focused || text !== "" || why !== "" || sent !== null;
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
				aria-label={t("ticketCommentPlaceholder")}
				className={styles.composerInput}
				data-ticket-comment-input=""
				onKeyDown={(event) => {
					if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
						event.preventDefault();
						if (!event.repeat) send();
					}
				}}
				onValueChange={type}
				placeholder={t("ticketCommentPlaceholder")}
				rows={expanded ? 3 : 1}
				value={text}
			/>
			{expanded ? (
				<div className={styles.composerFoot}>
					<span className={styles.composerHint}>{sent !== null ? t("ticketSaving") : t("ticketCommentHint")}</span>
					<Button
						data-ticket-comment-send=""
						disabled={text.trim() === "" || sent !== null}
						hierarchy="secondary"
						onClick={send}
					>
						{t("ticketCommentSend")}
					</Button>
				</div>
			) : null}
		</div>
	);
}
