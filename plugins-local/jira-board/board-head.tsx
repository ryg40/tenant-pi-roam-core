// The board head: project, board choice, sprint goal and days left, freshness, new ticket, and the sprint or Kanban rail.

import { IconButton } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { RefreshIcon, SettingsIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, useEffect, useState } from "react";
import styles from "./board.module.css";
import { BoardChoice } from "./board-choice.tsx";
import type { ColumnGroup, SprintRail } from "./board-logic.ts";
import { sprintRailOf } from "./board-logic.ts";
import type { HeldBoard } from "./hold.ts";
import { messages } from "./messages.ts";
import { settingsMessages } from "./messages-settings.ts";
import { NewTicket } from "./new-ticket.tsx";
import type { Board, BoardRef } from "./own.ts";

/** Props of the board head. */
export type BoardHeadProps = {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly groups: readonly ColumnGroup[];
	readonly boards: readonly BoardRef[];
	readonly at: number;
	readonly isDemo: boolean;
	readonly onSelectBoard: (id: string) => void;
	readonly onSettings: () => void;
	readonly readAgain: (ctx: Context) => Promise<void>;
	readonly onJumpColumn: (columnId: string) => void;
};

/** Board header row plus the full-width sprint or Kanban rail. */
export function BoardHead({
	held,
	board,
	groups,
	boards,
	at,
	isDemo,
	onSelectBoard,
	onSettings,
	readAgain,
	onJumpColumn,
}: BoardHeadProps) {
	const { t } = useMessages(messages);
	const { t: ts } = useMessages(settingsMessages);
	const refresh = useAction(held);
	const now = useClock(1000);
	const elapsed = Math.max(0, Math.floor((now - at) / 1000));
	const rail = sprintRailOf(board, groups, now);
	const styleLabel = board.style === "sprints" ? t("boardStyleSprints") : t("boardStyleFlow");

	return (
		<header className={styles.head}>
			<div className={styles.headRow}>
				<div className={styles.identity}>
					<div className={styles.projectLine}>
						<span className={styles.projectKey}>{board.project.key}</span>
						<span aria-hidden="true" className={styles.metaSep}>
							/
						</span>
						<span className={styles.styleLabel}>{styleLabel}</span>
						{isDemo ? <span className={styles.demoTag}>{t("demoTag")}</span> : null}
					</div>
					{boards.length > 1 ? (
						<h1 className={styles.boardHeading}>
							<BoardChoice board={board} boards={boards} onSelectBoard={onSelectBoard} />
						</h1>
					) : (
						<BoardChoice board={board} boards={boards} onSelectBoard={onSelectBoard} />
					)}
				</div>

				{board.sprint === null ? null : (
					<div className={styles.sprintMeta}>
						<div className={styles.sprintTop}>
							<span className={styles.sprintName}>{board.sprint.name}</span>
							{rail.time === null ? null : (
								<span className={styles.sprintDays} data-over={rail.time.daysLeft < 0 ? "true" : undefined}>
									{t("daysLeft", rail.time.daysLeft)}
								</span>
							)}
						</div>
						{board.sprint.goal === "" ? null : <p className={styles.sprintGoal}>{board.sprint.goal}</p>}
					</div>
				)}

				<div className={styles.headActions}>
					<div className={styles.freshness}>
						<span className={styles.readAge}>{elapsed < 2 ? t("readJustNow") : t("readAgo", elapsed)}</span>
						<IconButton
							aria-label={t("readAgain")}
							data-jb-refresh=""
							density="compact"
							disabled={refresh.pending}
							hierarchy="tertiary"
							onClick={() => {
								void refresh.run(readAgain);
							}}
							title={t("readAgain")}
						>
							<RefreshIcon />
						</IconButton>
						<IconButton
							aria-label={ts("settingsTitle")}
							data-jb-settings=""
							density="compact"
							hierarchy="tertiary"
							onClick={onSettings}
							title={ts("settingsTitle")}
						>
							<SettingsIcon />
						</IconButton>
					</div>
					<NewTicket board={board} held={held} />
				</div>
			</div>

			<SprintRailBar onJumpColumn={onJumpColumn} rail={rail} />
		</header>
	);
}

/** Progressive tint for `doing` segments so columns stay distinct regardless of Jira column IDs. */
function segmentTint(stage: SprintRail["segments"][number]["column"]["stage"], doingIndex: number, doingCount: number) {
	if (stage !== "doing") return undefined;
	const ratio = doingCount <= 1 ? 0.68 : 0.9 - (doingIndex / (doingCount - 1)) * 0.4;
	return { "--jb-seg-mix": `${Math.round(ratio * 100)}%` } as CSSProperties;
}

function SprintRailBar({
	rail,
	onJumpColumn,
}: {
	readonly rail: SprintRail;
	readonly onJumpColumn: (columnId: string) => void;
}) {
	const { t } = useMessages(messages);
	const hasTime = rail.time !== null;
	const todayPercent = rail.time === null ? 0 : rail.time.elapsedRatio * 100;
	const todayAlign = todayPercent < 8 ? "start" : todayPercent > 92 ? "end" : "center";
	const doingCount = rail.segments.filter((segment) => segment.column.stage === "doing").length;
	const totalCount = rail.segments.reduce((sum, segment) => sum + segment.count, 0);
	const totalPoints = rail.segments.reduce((sum, segment) => sum + segment.points, 0);
	let doingCursor = 0;

	const styled = rail.segments.map((segment) => ({
		segment,
		tint: segmentTint(segment.column.stage, segment.column.stage === "doing" ? doingCursor++ : 0, doingCount),
	}));

	return (
		<section
			aria-label={hasTime ? t("sprintProgress") : t("kanbanProgress")}
			className={styles.rail}
			data-has-time={hasTime ? "true" : "false"}
		>
			{rail.time === null ? null : (
				<div aria-hidden="true" className={styles.railTime}>
					<span className={styles.railElapsed} style={{ inlineSize: `${todayPercent}%` }} />
					<div className={styles.railTicks}>
						{Array.from({ length: rail.time.days + 1 }, (_, day) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: static day ticks indexed 0..N.
							<span className={styles.railTick} key={day} />
						))}
					</div>
					<span
						className={styles.railToday}
						data-align={todayAlign}
						style={{ insetInlineStart: `${todayPercent}%` }}
					>
						<span className={styles.railTodayLabel}>{t("today")}</span>
					</span>
				</div>
			)}

			<div className={styles.railWork}>
				{styled.map(({ segment, tint }) => {
					const label = t("railSegment", segment.column.name, segment.points, segment.count, rail.byPoints);
					const flexGrow = Math.max(segment.value, 0);
					if (flexGrow === 0) return null;
					return (
						<button
							aria-label={label}
							className={styles.railSegment}
							data-column-id={segment.column.id}
							data-stage={segment.column.stage}
							key={segment.column.id}
							onClick={() => onJumpColumn(segment.column.id)}
							style={{ flexGrow, ...tint }}
							title={label}
							type="button"
						/>
					);
				})}
			</div>

			{hasTime ? null : (
				<div className={styles.railLegend} data-jb-rail-legend="">
					{styled.map(({ segment, tint }) => (
						<button
							aria-label={t("railSegment", segment.column.name, segment.points, segment.count, rail.byPoints)}
							className={styles.railLegendItem}
							data-stage={segment.column.stage}
							key={segment.column.id}
							onClick={() => onJumpColumn(segment.column.id)}
							style={tint}
							type="button"
						>
							<span aria-hidden="true" className={styles.railSwatch} data-stage={segment.column.stage} />
							<span className={styles.railLegendName}>{segment.column.name}</span>
							<span className={styles.railLegendCount}>{segment.count}</span>
						</button>
					))}
					<span className={styles.railLegendTotal}>
						{rail.byPoints ? t("railTotalPoints", totalPoints, totalCount) : t("railTotalCards", totalCount)}
					</span>
				</div>
			)}
		</section>
	);
}

/** Keeps the freshness text ticking once per second without re-rendering columns or cards. */
function useClock(intervalMs: number): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), intervalMs);
		return () => clearInterval(timer);
	}, [intervalMs]);
	return now;
}
