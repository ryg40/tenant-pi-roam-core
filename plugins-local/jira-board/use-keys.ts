// Keyboard navigation (roving tabIndex, arrows, Home/End, m), Space pick-up/drop, Escape cancel, and focus return.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ColumnGroup } from "./board-logic.ts";
import { type Carried, carriedOf, dropped, type Landing, type MoveRequest } from "./carry.ts";
import { applySlotPreview, type ColumnInfo, createGhostClone, measureColumns } from "./drag.ts";
import type { LaneGroup, LaneMode } from "./filter.ts";
import { messages } from "./messages.ts";
import type { Board } from "./own.ts";

/** A card that the keys carry. Its landing can be a column that does not take it: then a drop is refused. */
type KeyDrag = { readonly card: Carried; readonly landing: Landing };

type KeyPreview = {
	readonly scopeRoot: HTMLElement;
	readonly sourceCardEl: HTMLElement;
	readonly cardHeight: number;
	readonly cardWidth: number;
	readonly ghost: HTMLElement;
	readonly slot: HTMLElement;
	readonly shifted: HTMLElement[];
	hoveredColEl: HTMLElement | null;
	readonly columns: ColumnInfo[];
};

type UseBoardKeysArgs = {
	readonly board: Board;
	readonly filteredGroups: readonly ColumnGroup[];
	readonly lanes: readonly LaneGroup[];
	readonly laneMode: LaneMode;
	readonly folded: ReadonlySet<string>;
	readonly open: string | null;
	readonly isPhone: boolean;
	/** The card in the hand, by pointer or by keys. */
	readonly carried: Carried | null;
	readonly online: boolean;
	readonly blockedIds: ReadonlySet<string> | null;
	readonly rootRef: RefObject<HTMLDivElement | null>;
	readonly scrollerRef: RefObject<HTMLDivElement | null>;
	readonly ghostLayerRef: RefObject<HTMLDivElement | null>;
	readonly searchRef: RefObject<HTMLInputElement | null>;
	readonly ghostClass: string;
	readonly slotClass: string;
	readonly shiftedClass: string;
	readonly setLiveText: (text: string) => void;
	readonly onPickUp: (card: Carried) => void;
	readonly onPutDown: () => void;
	readonly sendMove: (args: MoveRequest) => Promise<unknown>;
	readonly onOpenMenu: (key: string, columnId: string, anchor: HTMLElement) => void;
	readonly onSwitchColumn: (columnId: string, instant?: boolean) => void;
};

type UseBoardKeysResult = {
	readonly tabStopKey: string | null;
	/** The key of the card that the keys carry. */
	readonly pickedUpKey: string | null;
	readonly onCardFocus: (key: string) => void;
	readonly markMovedFocus: (key: string) => void;
};

/** True when `target` is inside a form control or popup overlay that owns arrow keys, Space, or `m`. */
function isForeignControl(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	const tag = target.tagName;
	if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
	return (
		target.closest(
			'[contenteditable="true"], [role="textbox"], [role="menu"], [role="dialog"], [role="listbox"], [role="combobox"]',
		) !== null
	);
}

/** Finds the card trigger button for `key` inside `root`. */
function triggerFor(root: HTMLElement, key: string): HTMLElement | null {
	return root.querySelector<HTMLElement>(`[data-jb-card-trigger="${CSS.escape(key)}"]`);
}

/** Focuses a card trigger if mounted and returns whether it succeeded. */
function focusCard(root: HTMLElement | null, key: string): boolean {
	if (root === null) return false;
	const button = triggerFor(root, key);
	if (button === null) return false;
	button.focus({ preventScroll: false });
	return true;
}

/** Returns visible column lists in visual order, skipping folded lanes. */
function buildNavColumns(
	filteredGroups: readonly ColumnGroup[],
	lanes: readonly LaneGroup[],
	laneMode: LaneMode,
	folded: ReadonlySet<string>,
): { readonly key: string; readonly columnId: string; readonly laneId: string | null }[][] {
	if (laneMode === "none") {
		return filteredGroups.map((group) =>
			group.tickets.map((ticket) => ({ key: ticket.key, columnId: group.column.id, laneId: null })),
		);
	}
	const colCount = filteredGroups.length;
	const cols: { key: string; columnId: string; laneId: string | null }[][] = Array.from(
		{ length: colCount },
		() => [],
	);
	for (const lane of lanes) {
		if (folded.has(lane.id)) continue;
		for (let c = 0; c < colCount; c += 1) {
			const colId = filteredGroups[c]?.column.id;
			if (colId === undefined) continue;
			for (const ticket of lane.cells[c] ?? []) {
				cols[c]?.push({ key: ticket.key, columnId: colId, laneId: lane.id });
			}
		}
	}
	return cols;
}

/** Picks the card in `candidates` closest in vertical center to `fromRect`, preferring `preferredLane`. */
function nearestCardKey(
	root: HTMLElement,
	candidates: readonly { readonly key: string; readonly laneId: string | null }[],
	fromRect: DOMRect | null,
	preferredLane: string | null,
): string | null {
	if (candidates.length === 0) return null;
	if (preferredLane !== null) {
		const sameLane = candidates.find((item) => item.laneId === preferredLane);
		if (sameLane !== undefined) return sameLane.key;
	}
	if (fromRect === null) return candidates[0]?.key ?? null;
	const targetY = fromRect.top + fromRect.height / 2;
	let bestKey = candidates[0]?.key ?? null;
	let bestDist = Number.POSITIVE_INFINITY;
	for (const item of candidates) {
		const el = root.querySelector<HTMLElement>(`[data-jb-card="${CSS.escape(item.key)}"]`);
		if (el === null) continue;
		const rect = el.getBoundingClientRect();
		const dist = Math.abs(rect.top + rect.height / 2 - targetY);
		if (dist < bestDist) {
			bestDist = dist;
			bestKey = item.key;
		}
	}
	return bestKey;
}

/** Manages roving card tabIndex, arrow navigation, Space drag-and-drop with live announcements, and focus restore. */
export function useBoardKeys({
	board,
	filteredGroups,
	lanes,
	laneMode,
	folded,
	open,
	isPhone,
	carried,
	online,
	blockedIds,
	rootRef,
	scrollerRef,
	ghostLayerRef,
	searchRef,
	ghostClass,
	slotClass,
	shiftedClass,
	setLiveText,
	onPickUp,
	onPutDown,
	sendMove,
	onOpenMenu,
	onSwitchColumn,
}: UseBoardKeysArgs): UseBoardKeysResult {
	const { t } = useMessages(messages);
	const [activeKey, setActiveKey] = useState<string | null>(null);
	const [keyDrag, setKeyDrag] = useState<KeyDrag | null>(null);

	const keyDragRef = useRef<KeyDrag | null>(null);
	const previewRef = useRef<KeyPreview | null>(null);
	const blockedRef = useRef<ReadonlySet<string> | null>(blockedIds);
	const boardRef = useRef(board);
	const prevOpenRef = useRef<string | null>(open);
	const refocusKeyRef = useRef<string | null>(null);
	const pendingOpenRefocusRef = useRef<string | null>(null);
	const rafRef = useRef(0);

	useLayoutEffect(() => {
		blockedRef.current = blockedIds;
		boardRef.current = board;
		keyDragRef.current = keyDrag;
	}, [blockedIds, board, keyDrag]);

	const navColumns = useMemo(
		() => buildNavColumns(filteredGroups, lanes, laneMode, folded),
		[filteredGroups, lanes, laneMode, folded],
	);

	const visibleKeys = useMemo(() => {
		const map = new Map<string, { readonly col: number; readonly row: number; readonly columnId: string }>();
		let first: string | null = null;
		for (let c = 0; c < navColumns.length; c += 1) {
			const list = navColumns[c] ?? [];
			for (let r = 0; r < list.length; r += 1) {
				const item = list[r];
				if (item === undefined) continue;
				if (first === null) first = item.key;
				map.set(item.key, { col: c, row: r, columnId: item.columnId });
			}
		}
		return { map, first };
	}, [navColumns]);

	const tabStopKey = activeKey !== null && visibleKeys.map.has(activeKey) ? activeKey : visibleKeys.first;

	const isBlocked = useCallback((column: string) => blockedRef.current?.has(column) === false, []);

	const positionKeyGhost = useCallback(
		(preview: KeyPreview) => {
			const drag = keyDragRef.current;
			const col = preview.columns.find((item) => item.id === drag?.landing.column);
			if (drag === null || col === undefined) return;
			const { index } = drag.landing;
			const bodyRect = col.body.getBoundingClientRect();
			const left = bodyRect.left + Math.max(0, (bodyRect.width - preview.cardWidth) / 2);
			let top = bodyRect.top + 8;
			if (isBlocked(col.id)) {
				preview.ghost.dataset.blocked = "true";
			} else {
				delete preview.ghost.dataset.blocked;
				const padTop = Number.parseFloat(getComputedStyle(col.body).paddingTop) || 0;
				let y = col.slotY[index] ?? col.endY;
				if (col.id === drag.card.fromColumn && index > col.startIndex) y -= preview.cardHeight + col.gap;
				const maxTop = Math.max(bodyRect.top + padTop, bodyRect.bottom - preview.cardHeight - padTop);
				top = Math.min(maxTop, Math.max(bodyRect.top + padTop, bodyRect.top + y - col.body.scrollTop));
			}
			preview.ghost.style.transform = `translate3d(${left}px, ${top}px, 0) scale(1.02)`;
		},
		[isBlocked],
	);

	const destroyPreview = useCallback(() => {
		cancelAnimationFrame(rafRef.current);
		rafRef.current = 0;
		const preview = previewRef.current;
		if (preview === null) return;
		previewRef.current = null;
		for (const el of preview.shifted) {
			el.style.transform = "";
			el.classList.remove(shiftedClass);
		}
		if (preview.hoveredColEl !== null) delete preview.hoveredColEl.dataset.dropTarget;
		preview.slot.remove();
		preview.ghost.remove();
		delete preview.scopeRoot.dataset.jbDragging;
		const boardEl = rootRef.current;
		if (boardEl !== null) delete boardEl.dataset.jbDragging;
		delete preview.sourceCardEl.dataset.jbDraggingSource;
	}, [rootRef, shiftedClass]);

	const syncPreview = useCallback(
		({ card, landing }: KeyDrag, scrollToSlot: boolean) => {
			const preview = previewRef.current;
			if (preview === null) return;
			const col = preview.columns.find((item) => item.id === landing.column);
			if (col === undefined) return;

			if (preview.hoveredColEl !== null) {
				delete preview.hoveredColEl.dataset.dropTarget;
				preview.hoveredColEl = null;
			}
			if (isBlocked(col.id)) {
				for (const el of preview.shifted) {
					el.style.transform = "";
					el.classList.remove(shiftedClass);
				}
				preview.shifted.length = 0;
				preview.slot.remove();
				positionKeyGhost(preview);
				return;
			}
			col.el.dataset.dropTarget = "true";
			preview.hoveredColEl = col.el;
			const y = applySlotPreview(
				col,
				landing.index,
				card.fromColumn,
				preview.cardHeight,
				preview.slot,
				shiftedClass,
				preview.shifted,
			);
			if (scrollToSlot) {
				const top = y - 12;
				const bottom = y + preview.cardHeight + 12;
				if (top < col.body.scrollTop) col.body.scrollTop = Math.max(0, top);
				else if (bottom > col.body.scrollTop + col.body.clientHeight) {
					col.body.scrollTop = bottom - col.body.clientHeight;
				}
			}
			positionKeyGhost(preview);
		},
		[isBlocked, positionKeyGhost, shiftedClass],
	);

	const columnNameOf = useCallback(
		(id: string) => boardRef.current.columns.find((col) => col.id === id)?.name ?? id,
		[],
	);

	/** The end of the gesture. Answers what was carried. */
	const putDown = useCallback((): KeyDrag | null => {
		const drag = keyDragRef.current;
		if (drag === null) return null;
		keyDragRef.current = null;
		destroyPreview();
		setKeyDrag(null);
		onPutDown();
		return drag;
	}, [destroyPreview, onPutDown]);

	/** Puts the card back. The focus stays where the person has it. */
	const putBack = useCallback(() => {
		const drag = putDown();
		if (drag === null) return;
		setLiveText(t("liveBackIn", drag.card.key, columnNameOf(drag.card.fromColumn)));
		setActiveKey(drag.card.key);
	}, [columnNameOf, putDown, setLiveText, t]);

	// The card is in the hand only while it has the focus and the page its link.
	useEffect(() => {
		const root = rootRef.current;
		if (keyDrag === null || root === null) return;
		if (!online) {
			putBack();
			return;
		}
		root.addEventListener("focusout", putBack);
		return () => root.removeEventListener("focusout", putBack);
	}, [keyDrag, online, putBack, rootRef]);

	// Keep the floating keyboard ghost aligned while columns or the board scroll/resize.
	useEffect(() => {
		if (keyDrag === null) return;
		const scroller = scrollerRef.current;
		const root = rootRef.current;
		const update = () => {
			cancelAnimationFrame(rafRef.current);
			rafRef.current = requestAnimationFrame(() => {
				const preview = previewRef.current;
				if (preview !== null) positionKeyGhost(preview);
			});
		};
		scroller?.addEventListener("scroll", update, { passive: true });
		root?.addEventListener("scroll", update, { passive: true, capture: true });
		window.addEventListener("resize", update, { passive: true });
		return () => {
			scroller?.removeEventListener("scroll", update);
			root?.removeEventListener("scroll", update, true);
			window.removeEventListener("resize", update);
		};
	}, [keyDrag, positionKeyGhost, rootRef, scrollerRef]);

	// Re-sync preview whenever async transition reachability arrives while holding a card.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the preview reads the blocked columns from their ref.
	useLayoutEffect(() => {
		if (keyDrag !== null) syncPreview(keyDrag, false);
	}, [blockedIds, keyDrag, syncPreview]);

	// Cancel a keyboard drag if the board switches or the held card disappears.
	useEffect(() => {
		if (keyDrag !== null && !visibleKeys.map.has(keyDrag.card.key)) putDown();
	}, [keyDrag, visibleKeys, putDown]);

	// Stop any preview if the board unmounts.
	useEffect(() => () => destroyPreview(), [destroyPreview]);

	// Restore focus to the card when the ticket panel closes (via ×, Escape, or Back).
	useLayoutEffect(() => {
		const prev = prevOpenRef.current;
		prevOpenRef.current = open;
		if (prev !== null && open === null) {
			pendingOpenRefocusRef.current = prev;
			setActiveKey(prev);
		}
		if (open !== null) return;
		const target = pendingOpenRefocusRef.current;
		if (target === null) return;
		pendingOpenRefocusRef.current = null;
		const root = rootRef.current;
		const active = document.activeElement;
		const safe = active === null || active === document.body || active === root || root?.contains(active) === true;
		if (!safe) return;
		if (!focusCard(root, target) && visibleKeys.first !== null) {
			focusCard(root, visibleKeys.first);
		}
	}, [open, rootRef, visibleKeys.first]);

	// Keep focus on a card after keyboard drop or menu move remounts it in another column.
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-run after filtered columns commit.
	useLayoutEffect(() => {
		const target = refocusKeyRef.current;
		if (target === null) return;
		if (focusCard(rootRef.current, target)) {
			setActiveKey(target);
			refocusKeyRef.current = null;
		}
	}, [filteredGroups, lanes, rootRef]);

	const startKeyDrag = useCallback(
		(key: string, fromColumn: string) => {
			const root = rootRef.current;
			const ghostLayer = ghostLayerRef.current;
			const ticket = boardRef.current.tickets.find((item) => item.key === key);
			if (root === null || ghostLayer === null || ticket === undefined) return;
			if (!online) {
				setLiveText(t("writeOffline"));
				return;
			}
			const cardEl = root.querySelector<HTMLElement>(`[data-jb-card="${CSS.escape(key)}"]`);
			if (cardEl === null) return;
			const laneEl = cardEl.closest<HTMLElement>("[data-jb-lane]");
			const scopeRoot = laneEl ?? root;
			const columns = measureColumns(scopeRoot, key);
			const home = columns.find((col) => col.id === fromColumn);
			if (home === undefined) return;
			const startIndex = Math.max(0, home.startIndex);
			const cardRect = cardEl.getBoundingClientRect();
			const ghost = createGhostClone(cardEl, cardRect.width, cardRect.height, ghostClass);
			ghost.dataset.jbKeyGhost = "true";
			ghostLayer.appendChild(ghost);

			const slot = document.createElement("div");
			slot.dataset.jbSlot = "true";
			slot.className = slotClass;
			slot.style.blockSize = `${cardRect.height}px`;

			cardEl.dataset.jbDraggingSource = "true";
			scopeRoot.dataset.jbDragging = "true";
			root.dataset.jbDragging = "true";

			const preview: KeyPreview = {
				scopeRoot,
				sourceCardEl: cardEl,
				cardHeight: cardRect.height,
				cardWidth: cardRect.width,
				ghost,
				slot,
				shifted: [],
				hoveredColEl: null,
				columns,
			};
			previewRef.current = preview;
			const card = carriedOf(boardRef.current, ticket, fromColumn, laneEl?.dataset.jbLane ?? null);
			const nextDrag: KeyDrag = { card, landing: { column: fromColumn, index: startIndex } };
			keyDragRef.current = nextDrag;
			setKeyDrag(nextDrag);
			onPickUp(card);
			syncPreview(nextDrag, false);
			setLiveText(t("livePickedUp", key, columnNameOf(fromColumn), startIndex + 1, home.cards.length + 1));
		},
		[columnNameOf, ghostClass, ghostLayerRef, online, onPickUp, rootRef, setLiveText, slotClass, syncPreview, t],
	);

	const dropKeyDrag = useCallback(() => {
		const drag = keyDragRef.current;
		const preview = previewRef.current;
		if (drag === null || preview === null) return;
		const { card, landing } = drag;
		if (isBlocked(landing.column)) {
			setLiveText(t("livePlaceBlocked", columnNameOf(landing.column)));
			return;
		}
		const target = preview.columns.find((col) => col.id === landing.column);
		if (target === undefined || (landing.column === card.fromColumn && landing.index === target.startIndex)) {
			putBack();
			return;
		}
		const releaseRect = preview.ghost.getBoundingClientRect();
		putDown();
		refocusKeyRef.current = card.key;
		setActiveKey(card.key);
		void sendMove(dropped(card, landing, target.cards, releaseRect));
	}, [columnNameOf, isBlocked, putBack, putDown, sendMove, setLiveText, t]);

	const moveKeyDrag = useCallback(
		(event: KeyboardEvent) => {
			const drag = keyDragRef.current;
			const cols = previewRef.current?.columns ?? [];
			const colAt = cols.findIndex((col) => col.id === drag?.landing.column);
			const curCol = cols[colAt];
			if (drag === null || curCol === undefined) return;
			const { index } = drag.landing;
			const land = (col: ColumnInfo, at: number) => {
				const nextDrag: KeyDrag = { ...drag, landing: { column: col.id, index: at } };
				keyDragRef.current = nextDrag;
				setKeyDrag(nextDrag);
				syncPreview(nextDrag, true);
				if (isBlocked(col.id)) setLiveText(t("livePlaceBlocked", columnNameOf(col.id)));
				else setLiveText(t("livePlace", columnNameOf(col.id), at + 1, col.cards.length + 1));
			};

			if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
				event.preventDefault();
				const nextCol = cols[colAt + (event.key === "ArrowLeft" ? -1 : 1)];
				if (nextCol === undefined) return;
				if (isPhone) onSwitchColumn(nextCol.id, true);
				else nextCol.el.scrollIntoView({ behavior: "auto", inline: "nearest", block: "nearest" });
				land(nextCol, isBlocked(nextCol.id) ? 0 : Math.min(index, nextCol.cards.length));
				return;
			}

			if (event.key === "ArrowUp" || event.key === "ArrowDown" || event.key === "Home" || event.key === "End") {
				event.preventDefault();
				if (isBlocked(curCol.id)) {
					setLiveText(t("livePlaceBlocked", columnNameOf(curCol.id)));
					return;
				}
				const max = curCol.cards.length;
				const nextIndex =
					event.key === "Home"
						? 0
						: event.key === "End"
							? max
							: Math.max(0, Math.min(max, index + (event.key === "ArrowUp" ? -1 : 1)));
				if (nextIndex !== index) land(curCol, nextIndex);
			}
		},
		[columnNameOf, isBlocked, isPhone, onSwitchColumn, setLiveText, syncPreview, t],
	);

	// Board-scoped key handling (no window/document listener, `preventDefault()` without `stopPropagation()`).
	useEffect(() => {
		const root = rootRef.current;
		if (root === null) return;
		const onKeyDown = (event: KeyboardEvent) => {
			const drag = keyDragRef.current;
			// A card in the hand of the pointer.
			if (event.defaultPrevented || (carried !== null && drag === null)) return;
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			// Another control has its own keys, also while a card is in the hand.
			if (isForeignControl(event.target)) return;
			// A held Space must not pick up and drop in turn.
			if (event.key === " " && event.repeat) {
				event.preventDefault();
				return;
			}

			if (drag !== null) {
				if (event.key === "Escape") {
					event.preventDefault();
					putBack();
					return;
				}
				if (event.key === " ") {
					event.preventDefault();
					dropKeyDrag();
					return;
				}
				if (event.key === "Enter") {
					event.preventDefault();
					return;
				}
				moveKeyDrag(event);
				return;
			}

			if (event.key === "/" && !event.shiftKey) {
				if (searchRef.current !== null) {
					event.preventDefault();
					searchRef.current.focus();
				}
				return;
			}

			const trigger =
				event.target instanceof Element ? event.target.closest<HTMLElement>("[data-jb-card-trigger]") : null;
			const focusedKey = trigger?.dataset.jbCardTrigger;
			if (focusedKey === undefined) return;
			const loc = visibleKeys.map.get(focusedKey);
			if (loc === undefined) return;

			if (event.key === " ") {
				event.preventDefault();
				startKeyDrag(focusedKey, loc.columnId);
				return;
			}

			if (event.key === "m" && !event.shiftKey) {
				event.preventDefault();
				const btn = root.querySelector<HTMLElement>(`[data-jb-card-menu-btn="${CSS.escape(focusedKey)}"]`);
				const card = root.querySelector<HTMLElement>(`[data-jb-card="${CSS.escape(focusedKey)}"]`);
				const anchor = btn ?? card;
				if (anchor !== null) onOpenMenu(focusedKey, loc.columnId, anchor);
				return;
			}

			const colList = navColumns[loc.col] ?? [];
			let targetKey: string | null = null;
			switch (event.key) {
				case "ArrowDown":
					if (loc.row + 1 < colList.length) targetKey = colList[loc.row + 1]?.key ?? null;
					break;
				case "ArrowUp":
					if (loc.row - 1 >= 0) targetKey = colList[loc.row - 1]?.key ?? null;
					break;
				case "Home":
					targetKey = colList[0]?.key ?? null;
					break;
				case "End":
					targetKey = colList.at(-1)?.key ?? null;
					break;
				case "ArrowLeft":
				case "ArrowRight": {
					const step = event.key === "ArrowLeft" ? -1 : 1;
					const curCard = root.querySelector<HTMLElement>(`[data-jb-card="${CSS.escape(focusedKey)}"]`);
					const curRect = curCard?.getBoundingClientRect() ?? null;
					const curLane = colList[loc.row]?.laneId ?? null;
					for (let c = loc.col + step; c >= 0 && c < navColumns.length; c += step) {
						const candidates = navColumns[c] ?? [];
						if (candidates.length === 0) continue;
						targetKey = nearestCardKey(root, candidates, curRect, curLane);
						break;
					}
					break;
				}
				default:
					return;
			}

			if (
				event.key === "ArrowDown" ||
				event.key === "ArrowUp" ||
				event.key === "ArrowLeft" ||
				event.key === "ArrowRight" ||
				event.key === "Home" ||
				event.key === "End"
			) {
				event.preventDefault();
				if (targetKey !== null && targetKey !== focusedKey) {
					setActiveKey(targetKey);
					focusCard(root, targetKey);
					const colId = visibleKeys.map.get(targetKey)?.columnId;
					if (isPhone && colId !== undefined && colId !== loc.columnId) {
						onSwitchColumn(colId, false);
					}
				}
			}
		};
		root.addEventListener("keydown", onKeyDown);
		return () => root.removeEventListener("keydown", onKeyDown);
	}, [
		carried,
		dropKeyDrag,
		isPhone,
		moveKeyDrag,
		navColumns,
		onOpenMenu,
		onSwitchColumn,
		putBack,
		rootRef,
		searchRef,
		startKeyDrag,
		visibleKeys,
	]);

	const onCardFocus = useCallback((key: string) => setActiveKey(key), []);
	const markMovedFocus = useCallback((key: string) => {
		refocusKeyRef.current = key;
	}, []);

	return { tabStopKey, pickedUpKey: keyDrag?.card.key ?? null, onCardFocus, markMovedFocus };
}
