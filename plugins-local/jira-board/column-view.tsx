// One board column: pinned head with count, load line and reachability state, plus its own scrolling body.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type PointerEvent as ReactPointerEvent, useState } from "react";
import styles from "./board.module.css";
import type { ColumnGroup } from "./board-logic.ts";
import type { CardMenuAnchor } from "./card-menu.tsx";
import { type CardNote, type CardPhase, CardView, type ChooseState } from "./card-view.tsx";
import { messages } from "./messages.ts";
import type { Column, Epic } from "./own.ts";

/** Props of one column head, shared by flat columns and the sticky lane header row. */
export type ColumnHeadProps = {
	readonly column: Column;
	readonly count: number;
	readonly totalCount: number;
	readonly points: number;
	readonly totalPoints: number;
	readonly filtered: boolean;
	readonly showPoints: boolean;
	readonly blocked: boolean;
	readonly lit: boolean;
	readonly scrolled?: boolean;
};

/** Props of one column. */
export type ColumnViewProps = {
	readonly group: ColumnGroup;
	readonly totalCount: number;
	readonly totalPoints: number;
	readonly filtered: boolean;
	readonly epics: ReadonlyMap<string, Epic>;
	readonly showPoints: boolean;
	readonly showPriority: boolean;
	readonly nowDay: number;
	readonly openKey: string | null;
	readonly tabStopKey: string | null;
	readonly pickedUpKey: string | null;
	readonly menuKey: string | null;
	readonly blocked: boolean;
	readonly lit: boolean;
	readonly phases: ReadonlyMap<string, CardPhase>;
	readonly notes: ReadonlyMap<string, CardNote>;
	readonly choosing: ReadonlyMap<string, ChooseState>;
	readonly onOpen: (key: string) => void;
	readonly onCardFocus: (key: string) => void;
	readonly onOpenMenu: (key: string, columnId: string, anchor: CardMenuAnchor) => void;
	readonly onDragStart: (event: ReactPointerEvent<HTMLElement>, key: string, columnId: string) => void;
	readonly onDismissNote: (key: string) => void;
	readonly onChooseWay: (key: string, wayId: string) => void;
	readonly onCloseChoose: (key: string) => void;
};

/** Shared column header showing counts ("4 of 14" when filtered), points, reachability, and total-card load line. */
export function ColumnHead({
	column,
	count,
	totalCount,
	points,
	totalPoints,
	filtered,
	showPoints,
	blocked,
	lit,
	scrolled = false,
}: ColumnHeadProps) {
	const { t } = useMessages(messages);
	// Load limits always measure every card in the column, ignoring active filters.
	const over = column.max !== null && totalCount > column.max;
	const full = column.max !== null && totalCount === column.max;
	const under = column.min !== null && totalCount < column.min;
	const loadTone = over ? "over" : full ? "full" : under ? "under" : column.stage === "done" ? "done" : "normal";
	const loadPercent =
		column.max !== null && column.max > 0
			? Math.min(100, (totalCount / column.max) * 100)
			: column.stage === "done"
				? 100
				: 0;

	return (
		<header
			className={styles.columnHead}
			data-lit={lit ? "true" : undefined}
			data-scrolled={scrolled ? "true" : undefined}
		>
			<div className={styles.columnHeadRow}>
				<h2 className={styles.columnName}>{column.name}</h2>
				<span className={styles.columnCounts}>
					{filtered ? (
						<span className={over ? styles.countOver : styles.countNum}>
							{t("filteredCount", count, totalCount)}
						</span>
					) : over && column.max !== null ? (
						<span className={styles.countOver}>{t("columnLimit", totalCount, column.max)}</span>
					) : (
						<span className={styles.countNum}>
							{column.max === null ? t("columnCount", totalCount) : `${totalCount}/${column.max}`}
						</span>
					)}
					{under && column.min !== null ? (
						<span className={styles.countMin}>{t("columnMin", column.min)}</span>
					) : null}
					{showPoints && totalPoints > 0 ? (
						<>
							<span aria-hidden="true" className={styles.countSep}>
								·
							</span>
							<span className={styles.countPoints}>
								{filtered ? t("columnPointsOf", points, totalPoints) : t("columnPoints", totalPoints)}
							</span>
						</>
					) : null}
				</span>
			</div>
			{blocked ? <div className={styles.noWayBadge}>{t("noWayFromHere")}</div> : null}
			<div aria-hidden="true" className={styles.loadTrack} data-has-limit={column.max !== null ? "true" : undefined}>
				<span className={styles.loadFill} data-load={loadTone} style={{ inlineSize: `${loadPercent}%` }} />
			</div>
		</header>
	);
}

/** One column with its sticky header and independent scroll container. */
export function ColumnView({
	group,
	totalCount,
	totalPoints,
	filtered,
	epics,
	showPoints,
	showPriority,
	nowDay,
	openKey,
	tabStopKey,
	pickedUpKey,
	menuKey,
	blocked,
	lit,
	phases,
	notes,
	choosing,
	onOpen,
	onCardFocus,
	onOpenMenu,
	onDragStart,
	onDismissNote,
	onChooseWay,
	onCloseChoose,
}: ColumnViewProps) {
	const { t } = useMessages(messages);
	const [scrolled, setScrolled] = useState(false);
	const { column, tickets, points } = group;

	return (
		<section
			aria-label={column.name}
			className={styles.column}
			data-drop-state={blocked ? "blocked" : "open"}
			data-jb-column={column.id}
			data-lit={lit ? "true" : undefined}
			data-stage={column.stage}
		>
			<ColumnHead
				blocked={blocked}
				column={column}
				count={tickets.length}
				filtered={filtered}
				lit={lit}
				points={points}
				scrolled={scrolled}
				showPoints={showPoints}
				totalCount={totalCount}
				totalPoints={totalPoints}
			/>

			<div
				className={styles.columnBody}
				data-jb-column-body=""
				onScroll={(event) => {
					const next = event.currentTarget.scrollTop > 2;
					if (next !== scrolled) setScrolled(next);
				}}
			>
				{tickets.length === 0 ? (
					<div className={styles.emptyColumn}>
						<span>{filtered && totalCount > 0 ? t("noMatches") : t("emptyColumn")}</span>
					</div>
				) : (
					tickets.map((ticket) => (
						<CardView
							choose={choosing.get(ticket.key)}
							columnId={column.id}
							epic={ticket.epic === null ? undefined : epics.get(ticket.epic)}
							isMenuOpen={menuKey === ticket.key}
							isOpen={openKey === ticket.key}
							isPickedUp={pickedUpKey === ticket.key}
							isTabStop={tabStopKey === ticket.key}
							key={ticket.key}
							note={notes.get(ticket.key)}
							nowDay={nowDay}
							onCardFocus={onCardFocus}
							onChooseWay={onChooseWay}
							onCloseChoose={onCloseChoose}
							onDismissNote={onDismissNote}
							onDragStart={onDragStart}
							onOpen={onOpen}
							onOpenMenu={onOpenMenu}
							phase={phases.get(ticket.key) ?? "rest"}
							showPoints={showPoints}
							showPriority={showPriority}
							stage={column.stage}
							ticket={ticket}
						/>
					))
				)}
			</div>
		</section>
	);
}
