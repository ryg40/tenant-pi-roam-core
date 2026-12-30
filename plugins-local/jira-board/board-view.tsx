// The board: head, toolbar or phone filter sheet, column strip, columns or lanes, the chat under them,
// mouse/touch/keyboard dragging, flights.

import { Notice } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type PointerEvent as ReactPointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import styles from "./board.module.css";
import { BoardHead } from "./board-head.tsx";
import { allowedColumnsFor, besideAt, DAY_MS, epicsByKey, groupBoardColumns } from "./board-logic.ts";
import { CardMenu, type CardMenuAnchor, type CardMenuState } from "./card-menu.tsx";
import { type Carried, carriedOf } from "./carry.ts";
import { ChatLine } from "./chat-line.tsx";
import { ColumnView } from "./column-view.tsx";
import { startCardDrag } from "./drag.ts";
import {
	type BoardViewPrefs,
	buildLanes,
	collectEpicOptions,
	collectPeopleOptions,
	collectTypeOptions,
	countGroupTickets,
	EMPTY_FILTER,
	filterColumnGroups,
	hasActiveFilter,
	type LaneMode,
	readBoardPrefs,
	toggleValue,
	withoutHidden,
	withTypesOf,
	writeBoardPrefs,
} from "./filter.ts";
import { type HeldBoard, hidesOf, useTicket } from "./hold.ts";
import { LanesView } from "./lane-view.tsx";
import laneStyles from "./lanes.module.css";
import { messages } from "./messages.ts";
import {
	type CardSnapshot,
	measureCardSnapshots,
	playCardFlights,
	playFilterExits,
	prefersReducedMotion,
} from "./motion.ts";
import type { Board, BoardRef, Trouble } from "./own.ts";
import { PhoneColumnStrip, PhoneFilterBar, usePhoneViewport } from "./phone-columns.tsx";
import type { OpenPrompt } from "./prompts.ts";
import { Toolbar } from "./toolbar.tsx";
import { useBoardKeys } from "./use-keys.ts";
import { useMoves } from "./use-moves.ts";
import { ViewMarks } from "./view-marks.tsx";

/** What the board gets of the page around it. */
export type BoardViewProps = {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly open: string | null;
	readonly onOpen: (key: string | null) => void;
	readonly boards?: readonly BoardRef[];
	readonly onSelectBoard?: (id: string) => void;
	readonly onSettings?: () => void;
	readonly onPrompt?: (prompt: OpenPrompt) => void;
	/** Reads the board again for a press of the person. */
	readonly readAgain: (ctx: Context) => Promise<void>;
	readonly at?: number;
	readonly trouble?: Trouble | null;
	readonly partial?: boolean;
	readonly online?: boolean;
	readonly isDemo?: boolean;
};

const LIT_MS = 1400;
const EMPTY_BOARDS: readonly BoardRef[] = [];

/** Whether `target` accepts typed text so Escape clears only the search input. */
function isTextField(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	const tag = target.tagName;
	if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
	return target.closest('[contenteditable="true"], [role="textbox"]') !== null;
}

/** The board. */
export function BoardView({
	held,
	board,
	open,
	onOpen,
	boards = EMPTY_BOARDS,
	onSelectBoard,
	onSettings,
	onPrompt,
	readAgain,
	at,
	trouble = null,
	partial = false,
	online = true,
	isDemo = false,
}: BoardViewProps) {
	const { t } = useMessages(messages);
	const isPhone = usePhoneViewport();
	const hides = hidesOf(held).card;
	const refreshAction = useAction(held);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const scrollerRef = useRef<HTMLDivElement | null>(null);
	const ghostLayerRef = useRef<HTMLDivElement | null>(null);
	const exitLayerRef = useRef<HTMLDivElement | null>(null);
	const searchRef = useRef<HTMLInputElement | null>(null);
	const allowedRef = useRef<ReadonlySet<string> | null>(null);
	const boardRef = useRef(board);
	const dragCleanupRef = useRef<(() => void) | null>(null);
	const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
	const prevSnapshotsRef = useRef<Map<string, CardSnapshot> | null>(null);
	const prevFilterRef = useRef<BoardViewPrefs["filter"] | null>(null);
	const prevLayoutKeyRef = useRef<string>(`${board.id}:none`);
	const prefsBoardRef = useRef(board.id);

	const [saved, setPrefs] = useState<BoardViewPrefs>(() => readBoardPrefs(board.id));
	const typeOptions = useMemo(() => collectTypeOptions(board), [board]);
	const prefs = useMemo(() => withTypesOf(saved, typeOptions), [saved, typeOptions]);
	const [carried, setCarried] = useState<Carried | null>(null);
	const [blockedIds, setBlockedIds] = useState<ReadonlySet<string> | null>(null);
	const [litColumn, setLitColumn] = useState<string | null>(null);
	const [liveText, setLiveText] = useState("");
	const [menuState, setMenuState] = useState<CardMenuState | null>(null);
	const [activeColumnId, setActiveColumnId] = useState<string>(() => board.columns[0]?.id ?? "");
	const [nowDay, setNowDay] = useState(() => Math.floor(Date.now() / DAY_MS));

	// Read localStorage once per board switch without re-reading on renders.
	useEffect(() => {
		if (prefsBoardRef.current === board.id) return;
		prefsBoardRef.current = board.id;
		setPrefs(readBoardPrefs(board.id));
		setMenuState(null);
		setActiveColumnId(board.columns[0]?.id ?? "");
	}, [board.id, board.columns]);

	useLayoutEffect(() => {
		boardRef.current = board;
	}, [board]);

	useEffect(() => {
		const timer = setInterval(() => setNowDay(Math.floor(Date.now() / DAY_MS)), 5 * 60_000);
		return () => clearInterval(timer);
	}, []);

	useEffect(() => {
		const timers = timersRef.current;
		return () => {
			dragCleanupRef.current?.();
			for (const timer of timers) clearTimeout(timer);
			timers.clear();
		};
	}, []);

	const updatePrefs = useCallback((updater: (current: BoardViewPrefs) => BoardViewPrefs) => {
		setPrefs((current) => {
			const next = updater(current);
			writeBoardPrefs(boardRef.current.id, next);
			return next;
		});
	}, []);

	// Keep Escape clearing the search field without interfering with keyboard drag cancellation.
	useEffect(() => {
		const root = rootRef.current;
		if (root === null) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.key !== "Escape") return;
			const inSearch = event.target === searchRef.current;
			if (!inSearch && isTextField(event.target)) return;
			if (inSearch || event.target === root) {
				updatePrefs((current) =>
					current.filter.query === "" ? current : { ...current, filter: { ...current.filter, query: "" } },
				);
			}
		};
		root.addEventListener("keydown", onKeyDown);
		return () => root.removeEventListener("keydown", onKeyDown);
	}, [updatePrefs]);

	const schedule = useCallback((fn: () => void, ms: number) => {
		const timer = setTimeout(() => {
			timersRef.current.delete(timer);
			fn();
		}, ms);
		timersRef.current.add(timer);
	}, []);

	const readAt = at ?? 0;
	const moves = useMoves({ held, board, at: readAt, online, rootRef, schedule, setLiveText });
	const { sendMove, prevRectsRef, pendingFlightsRef } = moves;
	const { filter, folded, hidden } = prefs;
	const laneMode: LaneMode = isPhone ? "none" : prefs.lanes;
	const isFiltered = hasActiveFilter(filter);

	const drawn = carried?.board ?? board;
	/** All columns, also those that do not show: the head and a move need them. */
	const everyGroup = useMemo(() => groupBoardColumns(drawn, moves.overlays), [drawn, moves.overlays]);
	const everyGroupRef = useRef(everyGroup);
	useLayoutEffect(() => {
		everyGroupRef.current = everyGroup;
	}, [everyGroup]);
	const allGroups = useMemo(() => withoutHidden(everyGroup, hidden), [everyGroup, hidden]);
	const shownColumnsRef = useRef(allGroups);
	useLayoutEffect(() => {
		shownColumnsRef.current = allGroups;
	}, [allGroups]);

	const filteredGroups = useMemo(() => filterColumnGroups(allGroups, filter), [allGroups, filter]);
	const totalCount = useMemo(() => countGroupTickets(everyGroup), [everyGroup]);
	const shownCount = useMemo(() => countGroupTickets(filteredGroups), [filteredGroups]);
	const epics = useMemo(() => epicsByKey(board.epics), [board.epics]);
	const peopleOptions = useMemo(() => collectPeopleOptions(board.tickets), [board.tickets]);
	const epicOptions = useMemo(() => collectEpicOptions(board), [board]);
	const foldedSet = useMemo(() => new Set(folded), [folded]);
	const lanes = useMemo(
		() => (laneMode === "none" ? [] : buildLanes(drawn, allGroups, filteredGroups, laneMode, isFiltered)),
		[drawn, allGroups, filteredGroups, laneMode, isFiltered],
	);

	const resolvedActiveColumn = allGroups.some(({ column }) => column.id === activeColumnId)
		? activeColumnId
		: (allGroups[0]?.column.id ?? "");

	const handleSwitchColumn = useCallback((columnId: string, instant = false) => {
		setActiveColumnId(columnId);
		const scroller = scrollerRef.current;
		const colEl = scroller?.querySelector<HTMLElement>(`[data-jb-column="${CSS.escape(columnId)}"]`);
		if (scroller === null || colEl === null || colEl === undefined) return;
		const behavior: ScrollBehavior = instant || prefersReducedMotion() ? "auto" : "smooth";
		scroller.scrollTo({ left: colEl.offsetLeft, behavior });
	}, []);

	const handleOpenMenu = useCallback((key: string, columnId: string, anchor: CardMenuAnchor) => {
		const ticket = boardRef.current.tickets.find((item) => item.key === key);
		if (ticket !== undefined) setMenuState({ key, columnId, seen: ticket.status.id, anchor });
	}, []);

	const handleCloseMenu = useCallback(() => {
		setMenuState(null);
	}, []);

	const handlePickUp = useCallback((card: Carried) => {
		setMenuState(null);
		allowedRef.current = null;
		setBlockedIds(null);
		setCarried(card);
	}, []);

	const handlePutDown = useCallback(() => {
		allowedRef.current = null;
		setBlockedIds(null);
		setCarried(null);
	}, []);

	// Without the link no move can be sent: the card goes back.
	useEffect(() => {
		if (!online) dragCleanupRef.current?.();
	}, [online]);

	const keys = useBoardKeys({
		board,
		filteredGroups,
		lanes,
		laneMode,
		folded: foldedSet,
		open,
		isPhone,
		carried,
		online,
		blockedIds,
		rootRef,
		scrollerRef,
		ghostLayerRef,
		searchRef,
		ghostClass: styles.dragGhost,
		slotClass: styles.dragSlot,
		shiftedClass: styles.dragShifted,
		setLiveText,
		onPickUp: handlePickUp,
		onPutDown: handlePutDown,
		sendMove,
		onOpenMenu: handleOpenMenu,
		onSwitchColumn: handleSwitchColumn,
	});

	// Play fade-out exits for filtered-out cards and FLIP flights (in the ghost layer across columns).
	// biome-ignore lint/correctness/useExhaustiveDependencies: layout keys drive card positions.
	useLayoutEffect(() => {
		const root = rootRef.current;
		if (root === null) return;
		const layoutKey = `${board.id}:${laneMode}`;
		const sameLayout = prevLayoutKeyRef.current === layoutKey;
		const prevFilter = prevFilterRef.current;
		const filterChanged = prevFilter !== null && prevFilter !== filter;
		const snapshots = measureCardSnapshots(root);
		const prevRects = prevRectsRef.current;

		if (sameLayout && filterChanged && prevSnapshotsRef.current !== null && exitLayerRef.current !== null) {
			const present = new Set<string>(snapshots.keys());
			playFilterExits(exitLayerRef.current, scrollerRef.current, prevSnapshotsRef.current, present);
		}
		if (sameLayout && prevRects !== null) {
			playCardFlights(
				root,
				ghostLayerRef.current,
				prevRects,
				pendingFlightsRef.current,
				"reorder",
				styles.flightGhost,
			);
			pendingFlightsRef.current.clear();
		} else {
			pendingFlightsRef.current.clear();
		}

		prevLayoutKeyRef.current = layoutKey;
		prevFilterRef.current = filter;
		prevSnapshotsRef.current = snapshots;
		const nextRects = new Map<string, DOMRect>();
		for (const [key, { rect }] of snapshots) nextRects.set(key, rect);
		prevRectsRef.current = nextRects;
	}, [board.id, laneMode, filteredGroups, folded, filter, prevRectsRef, pendingFlightsRef]);

	const handleAllowed = useCallback((allowed: ReadonlySet<string> | null) => {
		allowedRef.current = allowed;
		setBlockedIds(allowed);
	}, []);

	const handleDragStart = useCallback(
		(event: ReactPointerEvent<HTMLElement>, key: string, columnId: string) => {
			if (event.pointerType === "mouse" && event.button !== 0) return;
			if (event.pointerType !== "mouse" && event.pointerType !== "touch") return;
			const target = event.target as Element | null;
			if (target?.closest("[data-jb-interactive]") !== null && target !== null) return;
			const laneEl = event.currentTarget.closest<HTMLElement>("[data-jb-lane]");
			const root = laneEl ?? rootRef.current;
			const scroller = scrollerRef.current;
			const ghostLayer = ghostLayerRef.current;
			const ticket = boardRef.current.tickets.find((item) => item.key === key);
			if (root === null || scroller === null || ghostLayer === null || ticket === undefined || !online) return;
			dragCleanupRef.current?.();
			dragCleanupRef.current = startCardDrag({
				root,
				scroller,
				ghostLayer,
				cardEl: event.currentTarget,
				card: carriedOf(boardRef.current, ticket, columnId, laneEl?.dataset.jbLane ?? null),
				event: event.nativeEvent,
				getAllowed: () => allowedRef.current,
				onPickUp: handlePickUp,
				onPutDown: handlePutDown,
				onDrop: (move) => void sendMove(move),
				onSwitchColumn: (colId) => handleSwitchColumn(colId, true),
				ghostClass: styles.dragGhost,
				slotClass: styles.dragSlot,
				shiftedClass: styles.dragShifted,
			});
		},
		[handlePickUp, handlePutDown, handleSwitchColumn, online, sendMove],
	);

	const handleMenuMoveTo = useCallback(
		(key: string, toColumn: string, seen: string) => {
			const targetGroup = everyGroupRef.current.find((group) => group.column.id === toColumn);
			const otherKeys = (targetGroup?.tickets ?? []).filter((item) => item.key !== key).map((item) => item.key);
			keys.markMovedFocus(key);
			void sendMove({
				key,
				column: toColumn,
				seen,
				way: null,
				beside: besideAt(otherKeys, otherKeys.length),
			});
		},
		[keys, sendMove],
	);

	const handleMenuCopied = useCallback(
		(key: string, done: boolean) => {
			setLiveText(t(done ? "menuCopiedKey" : "menuNotCopied", key));
		},
		[t],
	);

	const jumpTo = useCallback(
		(columnId: string) => {
			if (isPhone) {
				handleSwitchColumn(columnId, false);
				return;
			}
			const root = rootRef.current;
			const escaped = CSS.escape(columnId);
			const col =
				root?.querySelector<HTMLElement>(`[data-jb-column-head="${escaped}"]`) ??
				root?.querySelector<HTMLElement>(`[data-jb-column="${escaped}"]`);
			col?.scrollIntoView({
				behavior: prefersReducedMotion() ? "auto" : "smooth",
				inline: "center",
				block: "nearest",
			});
			setLitColumn(columnId);
			schedule(() => setLitColumn((current) => (current === columnId ? null : current)), LIT_MS);
		},
		[handleSwitchColumn, isPhone, schedule],
	);

	const handleJumpColumn = useCallback(
		(columnId: string) => {
			if (shownColumnsRef.current.some(({ column }) => column.id === columnId)) return jumpTo(columnId);
			updatePrefs((cur) => ({ ...cur, hidden: cur.hidden.filter((id) => id !== columnId) }));
			// Once it is drawn.
			schedule(() => jumpTo(columnId), 0);
		},
		[jumpTo, schedule, updatePrefs],
	);

	const handlePhoneScroll = useCallback(() => {
		if (!isPhone) return;
		const scroller = scrollerRef.current;
		if (scroller === null || scroller.clientWidth <= 0) return;
		const index = Math.round(scroller.scrollLeft / scroller.clientWidth);
		const groups = shownColumnsRef.current;
		const col = groups[Math.max(0, Math.min(groups.length - 1, index))]?.column;
		if (col !== undefined) {
			setActiveColumnId((current) => (current === col.id ? current : col.id));
		}
	}, [isPhone]);

	const onQueryChange = useCallback(
		(query: string) => updatePrefs((cur) => ({ ...cur, filter: { ...cur.filter, query } })),
		[updatePrefs],
	);
	const onTogglePerson = useCallback(
		(id: string) =>
			updatePrefs((cur) => ({ ...cur, filter: { ...cur.filter, people: toggleValue(cur.filter.people, id) } })),
		[updatePrefs],
	);
	const onToggleEpic = useCallback(
		(key: string) =>
			updatePrefs((cur) => ({ ...cur, filter: { ...cur.filter, epics: toggleValue(cur.filter.epics, key) } })),
		[updatePrefs],
	);
	const onToggleType = useCallback(
		(id: string) =>
			updatePrefs((cur) => ({ ...cur, filter: { ...cur.filter, types: toggleValue(cur.filter.types, id) } })),
		[updatePrefs],
	);
	const onClear = useCallback(() => updatePrefs((cur) => ({ ...cur, filter: EMPTY_FILTER })), [updatePrefs]);
	const onLanesChange = useCallback(
		(mode: LaneMode) => updatePrefs((cur) => ({ ...cur, lanes: mode })),
		[updatePrefs],
	);
	const onToggleFold = useCallback(
		(laneId: string) => updatePrefs((cur) => ({ ...cur, folded: toggleValue(cur.folded, laneId) })),
		[updatePrefs],
	);
	const onShowAll = useCallback(
		() => updatePrefs((cur) => ({ ...cur, filter: { ...cur.filter, only: [] } })),
		[updatePrefs],
	);
	const onShowColumns = useCallback(() => updatePrefs((cur) => ({ ...cur, hidden: [] })), [updatePrefs]);
	const onChatView = useCallback((next: BoardViewPrefs) => updatePrefs(() => next), [updatePrefs]);
	const handleSelectBoard = useCallback((id: string) => onSelectBoard?.(id), [onSelectBoard]);
	const openCard = useCallback((key: string) => onOpen(key), [onOpen]);

	const menuTicket = useMemo(
		() => (menuState === null ? undefined : board.tickets.find((item) => item.key === menuState.key)),
		[board.tickets, menuState],
	);

	return (
		<div className={styles.board} data-jb-board={board.id} ref={rootRef} tabIndex={-1}>
			<BoardHead
				at={at ?? Date.now()}
				board={board}
				boards={boards}
				groups={everyGroup}
				held={held}
				isDemo={isDemo}
				onJumpColumn={handleJumpColumn}
				onSelectBoard={handleSelectBoard}
				onSettings={() => onSettings?.()}
				readAgain={readAgain}
			/>

			{isPhone ? (
				<PhoneFilterBar
					epics={epicOptions}
					filter={filter}
					onClear={onClear}
					onQueryChange={onQueryChange}
					onToggleEpic={onToggleEpic}
					onTogglePerson={onTogglePerson}
					onToggleType={onToggleType}
					people={peopleOptions}
					shownCount={shownCount}
					totalCount={totalCount}
					types={typeOptions}
				/>
			) : (
				<Toolbar
					epics={epicOptions}
					filter={filter}
					lanes={laneMode}
					onClear={onClear}
					onLanesChange={onLanesChange}
					onQueryChange={onQueryChange}
					onToggleEpic={onToggleEpic}
					onTogglePerson={onTogglePerson}
					onToggleType={onToggleType}
					people={peopleOptions}
					searchRef={searchRef}
					shownCount={shownCount}
					totalCount={totalCount}
					types={typeOptions}
				/>
			)}

			<ViewMarks columns={board.columns} onShowAll={onShowAll} onShowColumns={onShowColumns} prefs={prefs} />

			{!online || trouble !== null || partial ? (
				<div className={styles.notices}>
					{!online ? (
						<Notice.Root data-jb-banner="offline" semantic="warning">
							<Notice.Icon />
							<Notice.Title>{t("offlineOld")}</Notice.Title>
						</Notice.Root>
					) : trouble !== null ? (
						<Notice.Root data-jb-banner="stale" semantic="warning">
							<Notice.Icon />
							<Notice.Title>{t("failedOld", t("trouble", trouble.why, trouble.detail))}</Notice.Title>
							<Notice.Actions>
								<Notice.Action
									disabled={refreshAction.pending}
									onClick={() => void refreshAction.run(readAgain)}
								>
									{t("readAgain")}
								</Notice.Action>
							</Notice.Actions>
						</Notice.Root>
					) : null}
					{partial ? (
						<Notice.Root data-jb-banner="partial" semantic="information">
							<Notice.Icon />
							<Notice.Title>{t("partialNotice")}</Notice.Title>
						</Notice.Root>
					) : null}
				</div>
			) : null}

			{isPhone ? (
				<PhoneColumnStrip
					activeColumnId={resolvedActiveColumn}
					allGroups={allGroups}
					blockedIds={blockedIds}
					dragging={carried !== null}
					filtered={isFiltered}
					filteredGroups={filteredGroups}
					onSelectColumn={(colId) => handleSwitchColumn(colId, false)}
				/>
			) : null}

			{laneMode === "none" ? (
				<div className={styles.scroller} data-jb-scroller="" onScroll={handlePhoneScroll} ref={scrollerRef}>
					<div className={styles.columns}>
						{filteredGroups.map((group, index) => {
							const all = allGroups[index] ?? group;
							return (
								<ColumnView
									blocked={carried !== null && blockedIds !== null && !blockedIds.has(group.column.id)}
									choosing={moves.choosing}
									epics={epics}
									filtered={isFiltered}
									group={group}
									key={group.column.id}
									lit={litColumn === group.column.id}
									menuKey={menuState?.key ?? null}
									notes={moves.notes}
									nowDay={nowDay}
									onCardFocus={keys.onCardFocus}
									onChooseWay={moves.chooseWay}
									onCloseChoose={moves.closeChoose}
									onDismissNote={moves.dismissNote}
									onDragStart={handleDragStart}
									onOpen={openCard}
									onOpenMenu={handleOpenMenu}
									openKey={open}
									phases={moves.phases}
									pickedUpKey={keys.pickedUpKey}
									hides={hides}
									tabStopKey={keys.tabStopKey}
									totalCount={all.tickets.length}
									totalPoints={all.points}
								/>
							);
						})}
					</div>
				</div>
			) : (
				<LanesView
					allGroups={allGroups}
					blockedIds={blockedIds}
					choosing={moves.choosing}
					draggingLaneId={carried?.laneId ?? null}
					epics={epics}
					filtered={isFiltered}
					filteredGroups={filteredGroups}
					folded={foldedSet}
					lanes={lanes}
					litColumn={litColumn}
					menuKey={menuState?.key ?? null}
					notes={moves.notes}
					nowDay={nowDay}
					onCardFocus={keys.onCardFocus}
					onChooseWay={moves.chooseWay}
					onCloseChoose={moves.closeChoose}
					onDismissNote={moves.dismissNote}
					onDragStart={handleDragStart}
					onOpen={openCard}
					onOpenMenu={handleOpenMenu}
					onToggleFold={onToggleFold}
					openKey={open}
					phases={moves.phases}
					pickedUpKey={keys.pickedUpKey}
					scrollerRef={scrollerRef}
					hides={hides}
					tabStopKey={keys.tabStopKey}
				/>
			)}

			<ChatLine
				board={board}
				closeChoose={moves.moveChoose}
				held={held}
				key={board.id}
				onOpen={openCard}
				onPrompt={(prompt) => onPrompt?.(prompt)}
				onSettings={() => onSettings?.()}
				open={open}
				prefs={prefs}
				sendMove={sendMove}
				setPrefs={onChatView}
				shownKeys={() => filteredGroups.flatMap(({ tickets }) => tickets.map(({ key }) => key))}
			/>

			{carried === null ? null : (
				<DragTransitions
					board={board}
					fromColumn={carried.fromColumn}
					onAllowed={handleAllowed}
					seen={carried.seen}
					ticketKey={carried.key}
				/>
			)}

			{menuState === null || menuTicket === undefined ? null : (
				<CardMenu
					anchor={menuState.anchor}
					board={board}
					columnId={menuState.columnId}
					onClose={handleCloseMenu}
					onCopied={handleMenuCopied}
					onMoveTo={handleMenuMoveTo}
					onOpen={openCard}
					seen={menuState.seen}
					ticket={menuTicket}
				/>
			)}

			<div aria-hidden="true" className={laneStyles.exitLayer} ref={exitLayerRef} />
			<div aria-hidden="true" className={styles.ghostLayer} ref={ghostLayerRef} />
			<div aria-live="polite" className={styles.srOnly}>
				{liveText}
			</div>
		</div>
	);
}

/** Holds the dragged ticket only while dragging so transition reachability grays out blocked columns. */
function DragTransitions({
	board,
	ticketKey,
	fromColumn,
	seen,
	onAllowed,
}: {
	readonly board: Board;
	readonly ticketKey: string;
	readonly fromColumn: string;
	readonly seen: string;
	readonly onAllowed: (allowed: ReadonlySet<string> | null) => void;
}) {
	const hold = useTicket(board.id, ticketKey);
	const now = hold.kind === "ready" ? hold.held.data.now : undefined;

	useEffect(() => {
		onAllowed(now?.kind === "ticket" ? allowedColumnsFor(board, fromColumn, seen, now.details) : null);
	}, [board, fromColumn, seen, now, onAllowed]);

	return null;
}
