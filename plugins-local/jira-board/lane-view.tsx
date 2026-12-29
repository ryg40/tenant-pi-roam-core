// Swimlanes view: one sticky row of column heads above horizontal epic or person lane rows.

import { ChevronRightIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { ColumnGroup } from "./board-logic.ts";
import type { CardMenuAnchor } from "./card-menu.tsx";
import { type CardNote, type CardPhase, CardView, type ChooseState } from "./card-view.tsx";
import { ColumnHead } from "./column-view.tsx";
import { epicHueOf } from "./epic-hue.ts";
import type { LaneGroup } from "./filter.ts";
import styles from "./lanes.module.css";
import { hueStyle, PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import type { Epic } from "./own.ts";

/** Props of the swimlanes grid. */
export type LanesViewProps = {
	readonly lanes: readonly LaneGroup[];
	readonly allGroups: readonly ColumnGroup[];
	readonly filteredGroups: readonly ColumnGroup[];
	readonly filtered: boolean;
	readonly folded: ReadonlySet<string>;
	readonly epics: ReadonlyMap<string, Epic>;
	readonly showPoints: boolean;
	readonly showPriority: boolean;
	readonly nowDay: number;
	readonly openKey: string | null;
	readonly tabStopKey: string | null;
	readonly pickedUpKey: string | null;
	readonly menuKey: string | null;
	readonly draggingLaneId: string | null;
	readonly blockedIds: ReadonlySet<string> | null;
	readonly litColumn: string | null;
	readonly phases: ReadonlyMap<string, CardPhase>;
	readonly notes: ReadonlyMap<string, CardNote>;
	readonly choosing: ReadonlyMap<string, ChooseState>;
	readonly scrollerRef: RefObject<HTMLDivElement | null>;
	readonly onToggleFold: (laneId: string) => void;
	readonly onOpen: (key: string) => void;
	readonly onCardFocus: (key: string) => void;
	readonly onOpenMenu: (key: string, columnId: string, anchor: CardMenuAnchor) => void;
	readonly onDragStart: (event: ReactPointerEvent<HTMLElement>, key: string, columnId: string) => void;
	readonly onDismissNote: (key: string) => void;
	readonly onChooseWay: (key: string, wayId: string) => void;
	readonly onCloseChoose: (key: string) => void;
};

/** Renders sticky column heads and foldable horizontal lanes scrolling together as one area. */
export function LanesView({
	lanes,
	allGroups,
	filteredGroups,
	filtered,
	folded,
	epics,
	showPoints,
	showPriority,
	nowDay,
	openKey,
	tabStopKey,
	pickedUpKey,
	menuKey,
	draggingLaneId,
	blockedIds,
	litColumn,
	phases,
	notes,
	choosing,
	scrollerRef,
	onToggleFold,
	onOpen,
	onCardFocus,
	onOpenMenu,
	onDragStart,
	onDismissNote,
	onChooseWay,
	onCloseChoose,
}: LanesViewProps) {
	const { t } = useMessages(messages);
	const gridStyle = { "--jb-cols": allGroups.length } as CSSProperties;

	return (
		<div className={styles.scroller} data-jb-lanes-scroller="" data-jb-scroller="" ref={scrollerRef}>
			<div className={styles.grid} style={gridStyle}>
				<div className={styles.headsRow}>
					{allGroups.map((allGroup, index) => {
						const shown = filteredGroups[index] ?? allGroup;
						const colId = allGroup.column.id;
						const blocked = draggingLaneId !== null && blockedIds !== null && !blockedIds.has(colId);
						return (
							<div
								className={styles.headCell}
								data-drop-state={blocked ? "blocked" : "open"}
								data-jb-column-head={colId}
								data-lit={litColumn === colId ? "true" : undefined}
								key={colId}
							>
								<ColumnHead
									blocked={blocked}
									column={allGroup.column}
									count={shown.tickets.length}
									filtered={filtered}
									lit={litColumn === colId}
									points={shown.points}
									showPoints={showPoints}
									totalCount={allGroup.tickets.length}
									totalPoints={allGroup.points}
								/>
							</div>
						);
					})}
				</div>

				{lanes.length === 0 ? (
					<div className={styles.emptyLanes}>{t("noMatches")}</div>
				) : (
					lanes.map((lane) => {
						const isFolded = folded.has(lane.id);
						const isDraggingThis = draggingLaneId === lane.id;
						const isQuiet = draggingLaneId !== null && !isDraggingThis;
						const name =
							lane.kind === "epic"
								? (lane.epic?.name ?? (lane.epicKey === "" ? t("noEpic") : lane.epicKey))
								: lane.person === null
									? t("nobody")
									: lane.person.name;
						const countLabel =
							filtered && lane.count !== lane.totalCount
								? t("laneCardsOf", lane.count, lane.totalCount)
								: t("laneCards", lane.count);
						const epic = lane.epic;
						const pct = epic === null || epic.all === 0 ? 0 : Math.min(100, (epic.done / epic.all) * 100);

						return (
							<section
								aria-label={name}
								className={styles.lane}
								data-folded={isFolded ? "true" : undefined}
								data-jb-lane={lane.id}
								data-quiet={isQuiet ? "true" : undefined}
								key={lane.id}
								tabIndex={-1}
							>
								<div className={styles.laneHead}>
									<div className={styles.laneHeadInner}>
										<button
											aria-expanded={!isFolded}
											aria-label={isFolded ? t("unfoldLane", name) : t("foldLane", name)}
											className={styles.laneToggle}
											data-jb-lane-toggle={lane.id}
											onClick={() => onToggleFold(lane.id)}
											type="button"
										>
											<span
												aria-hidden="true"
												className={styles.chevron}
												data-open={!isFolded ? "true" : undefined}
											>
												<ChevronRightIcon />
											</span>
											{lane.kind === "epic" ? (
												<span
													aria-hidden="true"
													className={styles.epicBar}
													style={hueStyle(epicHueOf(epic ?? undefined))}
												/>
											) : (
												<PersonMark label={name} person={lane.person} size="small" />
											)}
											<span className={styles.laneName}>{name}</span>
											{lane.kind === "epic" && epic !== null ? (
												<span className={styles.laneKey}>{epic.key}</span>
											) : null}
										</button>

										<span className={styles.laneMeta}>
											<span className={styles.laneCount}>{countLabel}</span>
											{epic === null ? null : (
												<span
													className={styles.epicProgress}
													title={t("epicDoneTitle", epic.done, epic.all)}
												>
													<span aria-hidden="true" className={styles.epicTrack}>
														<span className={styles.epicFill} style={{ inlineSize: `${pct}%` }} />
													</span>
													<span className={styles.epicRatio}>
														{t("epicProgress", epic.done, epic.all)}
													</span>
												</span>
											)}
										</span>
									</div>
								</div>

								{isFolded ? null : (
									<div className={styles.laneCells}>
										{allGroups.map((allGroup, colIndex) => {
											const colId = allGroup.column.id;
											const tickets = lane.cells[colIndex] ?? [];
											const blocked = isDraggingThis && blockedIds !== null && !blockedIds.has(colId);
											return (
												<div
													className={styles.laneCell}
													data-drop-state={blocked ? "blocked" : "open"}
													data-empty={tickets.length === 0 ? "true" : undefined}
													data-jb-column={colId}
													data-stage={allGroup.column.stage}
													key={colId}
												>
													<div className={styles.cellBody} data-jb-column-body="">
														{tickets.map((ticket) => (
															<CardView
																choose={choosing.get(ticket.key)}
																columnId={colId}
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
																stage={allGroup.column.stage}
																ticket={ticket}
															/>
														))}
													</div>
												</div>
											);
										})}
									</div>
								)}
							</section>
						);
					})
				)}
			</div>
		</div>
	);
}
