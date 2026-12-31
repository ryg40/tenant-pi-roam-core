// One card on the board, memoized by ticket object identity: title, epic and labels, type and key, age ticks, note, choose
// menu.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	ChatBubbleIcon,
	CloseSmallIcon,
	MoreHorizIcon,
	Popover,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { memo, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./board.module.css";
import { dueBadgeOf } from "./board-logic.ts";
import type { CardMenuAnchor } from "./card-menu.tsx";
import { FlagIcon } from "./icons.tsx";
import look from "./look.module.css";
import { EpicMark, PersonMark, PriorityMark, TypeMarked } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { CardPart, Column, Epic, Ticket, Transition } from "./own.ts";

/** Note shown under a card when a move did not complete as requested. */
export type CardNote = {
	readonly tone: "negative" | "warning";
	readonly text: string;
	/** Whether the answer went with the link: the note goes when the board was read again. */
	readonly isLost: boolean;
};

/** Status chooser shown at the card when a column contains multiple reachable statuses. */
export type ChooseState = {
	readonly columnName: string;
	readonly ways: readonly Transition[];
};

/** Transient card state layered over its resting appearance. */
export type CardPhase = "rest" | "pending" | "taken" | "remote";

/** Props of one board card. */
export type CardViewProps = {
	readonly ticket: Ticket;
	readonly epic: Epic | undefined;
	readonly columnId: string;
	readonly stage: Column["stage"];
	/** The parts that the settings of the project switch off. */
	readonly hides: readonly CardPart[];
	/** Whole days of 24 hours in this status: a number and no clock, so a card draws again only when it changes. */
	readonly ageDays: number;
	/** The last midnight where the person is, for the due day only. */
	readonly nowDay: number;
	readonly isOpen: boolean;
	readonly isTabStop: boolean;
	readonly isPickedUp: boolean;
	readonly isMenuOpen: boolean;
	readonly phase: CardPhase;
	readonly note: CardNote | undefined;
	readonly choose: ChooseState | undefined;
	readonly onOpen: (key: string) => void;
	readonly onCardFocus: (key: string) => void;
	readonly onOpenMenu: (key: string, columnId: string, anchor: CardMenuAnchor) => void;
	readonly onDragStart: (event: ReactPointerEvent<HTMLElement>, key: string, columnId: string) => void;
	readonly onDismissNote: (key: string) => void;
	readonly onChooseWay: (key: string, wayId: string) => void;
	readonly onCloseChoose: (key: string) => void;
};

const MAX_AGE_TICKS = 10;

/** One memoized ticket card. */
export const CardView = memo(function CardView({
	ticket,
	epic,
	columnId,
	stage,
	hides,
	ageDays: daysInStatus,
	nowDay,
	isOpen,
	isTabStop,
	isPickedUp,
	isMenuOpen,
	phase,
	note,
	choose,
	onOpen,
	onCardFocus,
	onOpenMenu,
	onDragStart,
	onDismissNote,
	onChooseWay,
	onCloseChoose,
}: CardViewProps) {
	const { t } = useMessages(messages);
	const [cardEl, setCardEl] = useState<HTMLElement | null>(null);
	const ageDays = stage === "done" ? 0 : daysInStatus;
	const ageTicks = Math.min(MAX_AGE_TICKS, ageDays);
	const due = hides.includes("due") ? null : dueBadgeOf(ticket.due, stage, nowDay);
	const labels = hides.includes("labels") ? [] : ticket.labels;
	const visibleLabels = labels.slice(0, 2);
	const extraLabels = Math.max(0, labels.length - visibleLabels.length);
	const shownEpic = hides.includes("epic") ? undefined : epic;
	const ageTone = ageDays >= 8 ? "high" : ageDays >= 4 ? "mid" : "low";
	const hasMeta = shownEpic !== undefined || visibleLabels.length > 0 || ticket.subtasks !== null || due !== null;

	return (
		<article
			className={styles.card}
			data-jb-card={ticket.key}
			data-menu-open={isMenuOpen ? "true" : undefined}
			data-open={isOpen ? "true" : undefined}
			data-phase={phase === "rest" ? undefined : phase}
			data-picked-up={isPickedUp ? "true" : undefined}
			onContextMenu={(event) => {
				const target = event.target as Element | null;
				if (target?.closest("[data-jb-note]") !== null && target !== null) return;
				event.preventDefault();
				onOpenMenu(ticket.key, columnId, { x: event.clientX, y: event.clientY });
			}}
			onPointerDown={(event) => onDragStart(event, ticket.key, columnId)}
			ref={setCardEl}
		>
			<div className={styles.cardTop}>
				<button
					aria-pressed={isPickedUp ? true : undefined}
					className={styles.cardSummaryButton}
					data-jb-card-trigger={ticket.key}
					onClick={() => onOpen(ticket.key)}
					onFocus={() => onCardFocus(ticket.key)}
					tabIndex={isTabStop ? 0 : -1}
					type="button"
				>
					<span className={styles.cardSummary}>{ticket.summary}</span>
				</button>
				<button
					aria-expanded={isMenuOpen}
					aria-haspopup="menu"
					aria-label={t("cardMenuLabel", ticket.key)}
					className={styles.cardMenuBtn}
					data-jb-card-menu-btn={ticket.key}
					data-jb-interactive=""
					onClick={(event) => onOpenMenu(ticket.key, columnId, event.currentTarget)}
					tabIndex={-1}
					type="button"
				>
					<MoreHorizIcon />
				</button>
			</div>

			{phase === "remote" ? <div className={styles.movedBadge}>{t("movedInJira")}</div> : null}

			{hasMeta ? (
				<div className={styles.cardMeta}>
					{shownEpic === undefined ? null : <EpicMark epic={shownEpic} />}
					{visibleLabels.map((label) => (
						<span className={styles.labelWord} key={label}>
							{label}
						</span>
					))}
					{extraLabels > 0 ? <span className={styles.labelMore}>+{extraLabels}</span> : null}
					{ticket.subtasks === null ? null : (
						<span
							className={styles.subtasks}
							title={t("subtasksLabel", ticket.subtasks.done, ticket.subtasks.all)}
						>
							<span className={styles.subtaskTrack}>
								<span
									className={styles.subtaskFill}
									style={{
										inlineSize: `${
											ticket.subtasks.all === 0
												? 0
												: Math.min(100, (ticket.subtasks.done / ticket.subtasks.all) * 100)
										}%`,
									}}
								/>
							</span>
							<span>
								{ticket.subtasks.done}/{ticket.subtasks.all}
							</span>
						</span>
					)}
					{due === null ? null : (
						<span className={styles.due} data-due={due.kind}>
							{due.kind === "late"
								? t("dueLate", due.days)
								: due.kind === "today"
									? t("dueToday")
									: t("dueIn", due.days)}
						</span>
					)}
				</div>
			) : null}

			<div className={styles.cardFoot}>
				<TypeMarked type={ticket.type} />
				<span className={styles.cardKey}>{ticket.key}</span>
				{ticket.flagged ? (
					<span aria-label={t("flagged")} className={styles.flagMark} role="img" title={t("flagged")}>
						<FlagIcon />
					</span>
				) : null}
				<span className={styles.cardFootEnd}>
					{ticket.comments > 0 ? (
						<span className={styles.comments} title={t("commentsLabel", ticket.comments)}>
							<ChatBubbleIcon />
							<span>{ticket.comments}</span>
						</span>
					) : null}
					{ticket.points === null || hides.includes("points") ? null : (
						<span className={styles.points} title={t("pointsLabel", ticket.points)}>
							{ticket.points}
						</span>
					)}
					{ticket.priority === null || hides.includes("priority") ? null : (
						<PriorityMark priority={ticket.priority} />
					)}
					{ticket.assignee === null || hides.includes("assignee") ? null : (
						<PersonMark label={ticket.assignee.name} person={ticket.assignee} size="small" />
					)}
				</span>
			</div>

			{ageTicks > 0 ? (
				<div
					aria-label={t("ageLabel", ageDays)}
					className={styles.ageTicks}
					data-age={ageTone}
					role="img"
					title={t("ageLabel", ageDays)}
				>
					{Array.from({ length: ageTicks }, (_, tick) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: static tick marks indexed 0..N-1.
						<span className={styles.ageTick} key={tick} />
					))}
				</div>
			) : null}

			{phase === "pending" || phase === "taken" ? (
				<span aria-hidden="true" className={styles.moveLine} data-state={phase} />
			) : null}

			{note === undefined ? null : (
				<output className={styles.cardNote} data-jb-interactive="" data-jb-note="" data-tone={note.tone}>
					<span className={styles.cardNoteText}>{note.text}</span>
					<IconButton
						aria-label={t("closeNote")}
						density="compact"
						hierarchy="tertiary"
						onClick={() => onDismissNote(ticket.key)}
					>
						<CloseSmallIcon />
					</IconButton>
				</output>
			)}

			{choose === undefined || cardEl === null ? null : (
				<ChooseMenu
					anchor={cardEl}
					choose={choose}
					onChoose={onChooseWay}
					onClose={onCloseChoose}
					ticketKey={ticket.key}
				/>
			)}
		</article>
	);
});

function ChooseMenu({
	anchor,
	choose,
	ticketKey,
	onChoose,
	onClose,
}: {
	readonly anchor: HTMLElement;
	readonly choose: ChooseState;
	readonly ticketKey: string;
	readonly onChoose: (key: string, wayId: string) => void;
	readonly onClose: (key: string) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const openedRef = useRef(false);
	const pickedRef = useRef(false);
	const { onOpenChange } = popup;

	useLayoutEffect(() => {
		if (!openedRef.current) onOpenChange(true);
	}, [onOpenChange]);

	useEffect(() => {
		if (popup.open) {
			openedRef.current = true;
			return;
		}
		if (openedRef.current && !pickedRef.current) onClose(ticketKey);
	}, [popup.open, onClose, ticketKey]);

	const close = () => {
		onOpenChange(false);
	};

	return (
		<Popover.Root popup={popup}>
			<Popover.Portal>
				<Popover.Positioner align="start" anchor={anchor} side="bottom" sideOffset={6}>
					<Popover.Popup
						className={`${look.above} ${styles.choosePopup}`}
						data-jb-choose={ticketKey}
						data-jb-interactive=""
					>
						<Popover.Title className={styles.chooseTitle}>{t("chooseWayTitle", choose.columnName)}</Popover.Title>
						<div className={styles.chooseList}>
							{choose.ways.map((way) => (
								<Button
									className={styles.chooseItem}
									data-jb-way={way.id}
									density="compact"
									hierarchy="tertiary"
									key={way.id}
									onClick={() => {
										pickedRef.current = true;
										onOpenChange(false);
										onChoose(ticketKey, way.id);
									}}
								>
									<span className={styles.chooseName}>{way.name}</span>
									{way.needs.length === 0 ? null : (
										<span className={styles.chooseNeeds}>{t("chooseWayNeeds", way.needs)}</span>
									)}
								</Button>
							))}
						</div>
						<div className={styles.chooseFoot}>
							<Button className={styles.chooseCancel} density="compact" hierarchy="tertiary" onClick={close}>
								{t("cancel")}
							</Button>
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
