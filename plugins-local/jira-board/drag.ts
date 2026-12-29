// Pointer-event drag engine for mouse and touch drags, plus shared column slot previews for keyboard moves.

import { type Carried, dropped, type Landing, type MoveRequest } from "./carry.ts";
import { prefersReducedMotion } from "./motion.ts";

/** How far the mouse must move before a press becomes a drag. */
const PICKUP_PX = 4;

/** How long a finger must hold still on a card before it picks the card up. */
const TOUCH_HOLD_MS = 220;

/** How far a finger may move during the hold before native scrolling wins. */
const TOUCH_SLOP_PX = 8;

/** How long a held card must rest on a phone column strip chip before that column scrolls in. */
const STRIP_HOLD_MS = 400;

/** Maximum tilt in degrees at fast horizontal drag speed. */
const MAX_TILT_DEG = 3;

/** Edge distance in pixels that starts auto-scrolling a column or the board. */
const SCROLL_EDGE_PX = 48;

/** Maximum scroll speed in pixels per animation frame. */
const SCROLL_MAX_PX = 14;

/** One measured card slot inside a column body. */
export type CardSlotInfo = {
	readonly key: string;
	readonly el: HTMLElement;
	readonly midY: number;
};

/** Geometry of one mounted column measured without React renders. */
export type ColumnInfo = {
	readonly id: string;
	readonly el: HTMLElement;
	readonly body: HTMLElement;
	readonly cards: CardSlotInfo[];
	readonly slotY: number[];
	readonly endY: number;
	readonly gap: number;
	readonly startIndex: number;
};

/** Callbacks and live getters needed while dragging. */
export type DragOptions = {
	readonly root: HTMLElement;
	readonly scroller: HTMLElement;
	readonly ghostLayer: HTMLElement;
	readonly cardEl: HTMLElement;
	readonly card: Carried;
	readonly event: PointerEvent;
	readonly getAllowed: () => ReadonlySet<string> | null;
	readonly onPickUp: (card: Carried) => void;
	/** The card is not in the hand any more: dropped, put back or taken away. */
	readonly onPutDown: () => void;
	readonly onDrop: (move: MoveRequest) => void;
	readonly onSwitchColumn?: (columnId: string) => void;
	readonly ghostClass: string;
	readonly slotClass: string;
	readonly shiftedClass: string;
};

/** Measures every mounted column inside `root`, excluding `movingKey` from its card list. */
export function measureColumns(root: HTMLElement, movingKey: string): ColumnInfo[] {
	const columns: ColumnInfo[] = [];
	for (const colEl of root.querySelectorAll<HTMLElement>("[data-jb-column]")) {
		const id = colEl.dataset.jbColumn;
		const body = colEl.querySelector<HTMLElement>("[data-jb-column-body]");
		if (id === undefined || body === null) continue;
		const bodyStyle = getComputedStyle(body);
		const gap = Number.parseFloat(bodyStyle.rowGap || bodyStyle.gap) || 6;
		const padTop = Number.parseFloat(bodyStyle.paddingTop) || 0;
		const bodyRect = body.getBoundingClientRect();
		const cards: CardSlotInfo[] = [];
		const slotY: number[] = [];
		let startIndex = -1;
		let rawIndex = 0;
		let cursorY = padTop;
		for (const el of body.querySelectorAll<HTMLElement>("[data-jb-card]")) {
			const cKey = el.dataset.jbCard;
			if (cKey === undefined) continue;
			const rect = el.getBoundingClientRect();
			if (cKey === movingKey) {
				startIndex = rawIndex;
				continue;
			}
			const relTop = rect.top - bodyRect.top + body.scrollTop;
			cards.push({ key: cKey, el, midY: relTop + rect.height / 2 });
			slotY.push(relTop);
			cursorY = relTop + rect.height + gap;
			rawIndex += 1;
		}
		columns.push({
			id,
			el: colEl,
			body,
			cards,
			slotY,
			endY: cards.length === 0 ? padTop : cursorY,
			gap,
			startIndex,
		});
	}
	return columns;
}

/** Shifts siblings in `col` around `index` and places `slotEl` where the card would land. */
export function applySlotPreview(
	col: ColumnInfo,
	index: number,
	fromColumn: string,
	cardHeight: number,
	slotEl: HTMLElement | null,
	shiftedClass: string,
	shifted: HTMLElement[],
): number {
	for (const el of shifted) {
		el.style.transform = "";
		el.classList.remove(shiftedClass);
	}
	shifted.length = 0;

	const shift = cardHeight + col.gap;
	if (col.id === fromColumn) {
		// In the source column, the hidden card still occupies `startIndex`, so shift only cards in between.
		if (index > col.startIndex) {
			for (let i = col.startIndex; i < index; i += 1) {
				const card = col.cards[i];
				if (card === undefined) continue;
				card.el.classList.add(shiftedClass);
				card.el.style.transform = `translate3d(0, ${-shift}px, 0)`;
				shifted.push(card.el);
			}
		} else if (index < col.startIndex) {
			for (let i = index; i < col.startIndex; i += 1) {
				const card = col.cards[i];
				if (card === undefined) continue;
				card.el.classList.add(shiftedClass);
				card.el.style.transform = `translate3d(0, ${shift}px, 0)`;
				shifted.push(card.el);
			}
		}
	} else {
		for (let i = index; i < col.cards.length; i += 1) {
			const card = col.cards[i];
			if (card === undefined) continue;
			card.el.classList.add(shiftedClass);
			card.el.style.transform = `translate3d(0, ${shift}px, 0)`;
			shifted.push(card.el);
		}
	}

	let y = col.slotY[index] ?? col.endY;
	if (col.id === fromColumn && index > col.startIndex) y -= shift;
	if (slotEl !== null) {
		if (col.id === fromColumn && index === col.startIndex) {
			slotEl.remove();
		} else {
			if (slotEl.parentElement !== col.body) col.body.appendChild(slotEl);
			slotEl.style.transform = `translate3d(0, ${y}px, 0)`;
		}
	}
	return y;
}

/** Creates an inert floating clone of `cardEl` for drag or keyboard previews. */
export function createGhostClone(cardEl: HTMLElement, width: number, height: number, ghostClass: string): HTMLElement {
	const clone = cardEl.cloneNode(true) as HTMLElement;
	delete clone.dataset.jbCard;
	delete clone.dataset.jbDraggingSource;
	for (const inner of clone.querySelectorAll<HTMLElement>("[data-jb-card]")) delete inner.dataset.jbCard;
	for (const inner of clone.querySelectorAll<HTMLElement>("[data-jb-card-trigger]")) {
		delete inner.dataset.jbCardTrigger;
		inner.setAttribute("tabindex", "-1");
	}
	for (const inner of clone.querySelectorAll<HTMLElement>("[data-jb-card-menu-btn]")) inner.remove();
	clone.dataset.jbGhost = "true";
	clone.setAttribute("aria-hidden", "true");
	clone.className = `${cardEl.className} ${ghostClass}`;
	clone.style.inlineSize = `${width}px`;
	clone.style.blockSize = `${height}px`;
	return clone;
}

/** Starts listening for a mouse press (4 px) or touch press (220 ms hold) to drag a card. Returns what puts it back. */
export function startCardDrag(options: DragOptions): () => void {
	const { event, card, cardEl, root, scroller, ghostLayer } = options;
	const { key, fromColumn } = card;
	const isTouch = event.pointerType === "touch";
	const startX = event.clientX;
	const startY = event.clientY;
	const pointerId = event.pointerId;
	const cardRect = cardEl.getBoundingClientRect();
	const offsetX = startX - cardRect.left;
	const offsetY = startY - cardRect.top;
	const reduced = prefersReducedMotion();

	let active = false;
	let finished = false;
	let lastX = startX;
	let lastY = startY;
	let lastTime = performance.now();
	let tilt = 0;
	let ghost: HTMLElement | null = null;
	let slotEl: HTMLElement | null = null;
	/** `null`: the hand is over no column that takes the card, and a release moves nothing. */
	let landing: Landing | null = null;
	let columns: ColumnInfo[] = [];
	const shifted: HTMLElement[] = [];
	let rafId = 0;
	let hoveredColEl: HTMLElement | null = null;
	let hoverStripEl: HTMLElement | null = null;
	let stripTimer: ReturnType<typeof setTimeout> | null = null;
	let holdTimer: ReturnType<typeof setTimeout> | null = null;
	let pickupScale = 1;
	let pickupStart = 0;
	let savedRootTouchAction = "";
	let savedScrollerTouchAction = "";
	let savedCardTouchAction = "";

	const clearStripHover = (): void => {
		if (stripTimer !== null) {
			clearTimeout(stripTimer);
			stripTimer = null;
		}
		if (hoverStripEl !== null) {
			delete hoverStripEl.dataset.stripHover;
			hoverStripEl = null;
		}
	};

	const clearShifts = (): void => {
		for (const el of shifted) {
			el.style.transform = "";
			el.classList.remove(options.shiftedClass);
		}
		shifted.length = 0;
	};

	const setTargetHighlight = (colEl: HTMLElement | null): void => {
		if (hoveredColEl === colEl) return;
		if (hoveredColEl !== null) delete hoveredColEl.dataset.dropTarget;
		hoveredColEl = colEl;
		if (colEl !== null) colEl.dataset.dropTarget = "true";
	};

	const placeGhost = (x: number, y: number, deg: number): void => {
		if (ghost === null) return;
		const left = x - offsetX;
		const top = y - offsetY;
		if (reduced) {
			ghost.style.transform = `translate3d(${left}px, ${top}px, 0)`;
			return;
		}
		const liftProgress = Math.min(1, (performance.now() - pickupStart) / 120);
		pickupScale = 1 + 0.02 * liftProgress;
		ghost.style.transform = `translate3d(${left}px, ${top}px, 0) scale(${pickupScale.toFixed(4)}) rotate(${deg.toFixed(2)}deg)`;
	};

	const applyPlacement = (col: ColumnInfo, index: number): void => {
		applySlotPreview(col, index, fromColumn, cardRect.height, slotEl, options.shiftedClass, shifted);
	};

	const isOver = (el: Element): boolean => {
		const rect = el.getBoundingClientRect();
		return lastX >= rect.left && lastX <= rect.right && lastY >= rect.top && lastY <= rect.bottom;
	};

	/** Lights the chip of the phone strip under the hand, and brings its column in after a rest on it. */
	const hoverStrip = (chip: HTMLElement | null, columnId: string): void => {
		if (chip === hoverStripEl) return;
		clearStripHover();
		if (chip === null) return;
		hoverStripEl = chip;
		chip.dataset.stripHover = "true";
		stripTimer = setTimeout(() => {
			stripTimer = null;
			if (!finished) options.onSwitchColumn?.(columnId);
		}, STRIP_HOLD_MS);
	};

	/** The landing under the hand. A column that is scrolled out of sight is none, though its box is there. */
	const landingAt = (): Landing | null => {
		const strip = root.closest("[data-jb-board]")?.querySelector<HTMLElement>("[data-jb-phone-strip]");
		const chips = strip?.querySelectorAll<HTMLElement>("[data-jb-strip-col]") ?? [];
		const chip = [...chips].find(isOver);
		const col =
			chip !== undefined
				? columns.find(({ id }) => id === chip.dataset.jbStripCol)
				: isOver(scroller)
					? columns.find(({ el }) => isOver(el))
					: undefined;
		const allowed = options.getAllowed();
		if (col === undefined || (allowed !== null && !allowed.has(col.id))) {
			hoverStrip(null, "");
			return null;
		}
		hoverStrip(chip ?? null, col.id);
		if (chip !== undefined)
			return { column: col.id, index: col.id === fromColumn ? col.startIndex : col.cards.length };
		const localY = lastY - col.body.getBoundingClientRect().top + col.body.scrollTop;
		const index = col.cards.findIndex(({ midY }) => localY < midY);
		return { column: col.id, index: index < 0 ? col.cards.length : index };
	};

	const hitTest = (): void => {
		const next = landingAt();
		if (next?.column === landing?.column && next?.index === landing?.index) return;
		landing = next;
		const col = columns.find(({ id }) => id === next?.column);
		setTargetHighlight(col?.el ?? null);
		// Over no column the card's slot is its old place again.
		const slotCol = col ?? columns.find(({ id }) => id === fromColumn);
		if (slotCol !== undefined) applyPlacement(slotCol, next?.index ?? slotCol.startIndex);
	};

	const stepAutoScroll = (): void => {
		if (!active || finished) return;
		const scrollerRect = scroller.getBoundingClientRect();
		const hasStrip = root.closest("[data-jb-board]")?.querySelector("[data-jb-phone-strip]") !== null;
		// On phone, column switches happen via holding over the strip rather than horizontal edge scrolling.
		if (!hasStrip && lastY >= scrollerRect.top && lastY <= scrollerRect.bottom) {
			if (lastX < scrollerRect.left + SCROLL_EDGE_PX) {
				const strength = 1 - Math.max(0, lastX - scrollerRect.left) / SCROLL_EDGE_PX;
				scroller.scrollLeft -= Math.ceil(strength * SCROLL_MAX_PX);
			} else if (lastX > scrollerRect.right - SCROLL_EDGE_PX) {
				const strength = 1 - Math.max(0, scrollerRect.right - lastX) / SCROLL_EDGE_PX;
				scroller.scrollLeft += Math.ceil(strength * SCROLL_MAX_PX);
			}
		}
		const hovered = columns.find((col) => col.el === hoveredColEl);
		if (hovered !== undefined && isOver(scroller)) {
			const rect = hovered.body.getBoundingClientRect();
			if (lastY < rect.top + SCROLL_EDGE_PX) {
				const strength = 1 - Math.max(0, lastY - rect.top) / SCROLL_EDGE_PX;
				hovered.body.scrollTop -= Math.ceil(strength * SCROLL_MAX_PX);
			} else if (lastY > rect.bottom - SCROLL_EDGE_PX) {
				const strength = 1 - Math.max(0, rect.bottom - lastY) / SCROLL_EDGE_PX;
				hovered.body.scrollTop += Math.ceil(strength * SCROLL_MAX_PX);
			}
		}
		if (Math.abs(tilt) > 0.05) tilt *= 0.85;
		else tilt = 0;
		if (pickupScale < 1.02 || tilt !== 0) placeGhost(lastX, lastY, tilt);
		hitTest();
		rafId = requestAnimationFrame(stepAutoScroll);
	};

	const begin = (): void => {
		if (active || finished) return;
		active = true;
		if (holdTimer !== null) {
			clearTimeout(holdTimer);
			holdTimer = null;
		}
		pickupStart = performance.now();
		columns = measureColumns(root, key);

		ghost = createGhostClone(cardEl, cardRect.width, cardRect.height, options.ghostClass);
		ghostLayer.appendChild(ghost);

		slotEl = document.createElement("div");
		slotEl.dataset.jbSlot = "true";
		slotEl.className = options.slotClass;
		slotEl.style.blockSize = `${cardRect.height}px`;

		savedRootTouchAction = root.style.touchAction;
		savedScrollerTouchAction = scroller.style.touchAction;
		savedCardTouchAction = cardEl.style.touchAction;
		root.style.touchAction = "none";
		scroller.style.touchAction = "none";
		cardEl.style.touchAction = "none";

		cardEl.dataset.jbDraggingSource = "true";
		root.dataset.jbDragging = "true";
		const boardEl = root.closest<HTMLElement>("[data-jb-board]");
		if (boardEl !== null) boardEl.dataset.jbDragging = "true";
		// Keep key handling on the board element itself rather than adding a window keydown listener.
		(boardEl ?? root).focus({ preventScroll: true });
		options.onPickUp(card);

		placeGhost(lastX, lastY, 0);
		hitTest();
		rafId = requestAnimationFrame(stepAutoScroll);
	};

	const suppressClick = (ev: MouseEvent): void => {
		ev.preventDefault();
		ev.stopPropagation();
	};

	const onContextMenu = (ev: MouseEvent): void => {
		if (isTouch || active) ev.preventDefault();
	};

	const onTouchMove = (ev: TouchEvent): void => {
		// Prevent page and column scrolling while a card is held in the hand.
		if (active) ev.preventDefault();
	};

	const cleanup = (didDrag: boolean): void => {
		if (finished) return;
		finished = true;
		if (holdTimer !== null) {
			clearTimeout(holdTimer);
			holdTimer = null;
		}
		clearStripHover();
		cancelAnimationFrame(rafId);
		window.removeEventListener("pointermove", onMove);
		window.removeEventListener("pointerup", onUp);
		window.removeEventListener("pointercancel", onCancelEvent);
		window.removeEventListener("touchmove", onTouchMove);
		document.removeEventListener("contextmenu", onContextMenu, true);
		root.removeEventListener("keydown", onKeyDown, true);
		const boardEl = root.closest<HTMLElement>("[data-jb-board]");
		boardEl?.removeEventListener("keydown", onKeyDown, true);
		clearShifts();
		setTargetHighlight(null);
		if (active) {
			root.style.touchAction = savedRootTouchAction;
			scroller.style.touchAction = savedScrollerTouchAction;
			cardEl.style.touchAction = savedCardTouchAction;
		}
		delete cardEl.dataset.jbDraggingSource;
		delete root.dataset.jbDragging;
		if (boardEl !== null) delete boardEl.dataset.jbDragging;
		slotEl?.remove();
		ghost?.remove();
		if (didDrag) {
			window.addEventListener("click", suppressClick, true);
			setTimeout(() => window.removeEventListener("click", suppressClick, true), 0);
		}
	};

	const onMove = (ev: PointerEvent): void => {
		if (ev.pointerId !== pointerId || finished) return;
		const now = performance.now();
		const dt = Math.max(8, now - lastTime);
		const dx = ev.clientX - lastX;
		lastX = ev.clientX;
		lastY = ev.clientY;
		lastTime = now;

		if (!active) {
			const moved = Math.hypot(lastX - startX, lastY - startY);
			if (isTouch) {
				// Movement before 220 ms is a scroll gesture, so cancel the hold timer and leave scrolling native.
				if (moved >= TOUCH_SLOP_PX) cleanup(false);
				return;
			}
			if (moved < PICKUP_PX) return;
			begin();
		}
		const velocity = dx / dt;
		tilt = Math.max(-MAX_TILT_DEG, Math.min(MAX_TILT_DEG, velocity * 2.2));
		placeGhost(lastX, lastY, tilt);
		hitTest();
	};

	const onUp = (ev: PointerEvent): void => {
		if (ev.pointerId !== pointerId || finished) return;
		if (!active) {
			cleanup(false);
			return;
		}
		lastX = ev.clientX;
		lastY = ev.clientY;
		hitTest();
		const releaseRect = ghost?.getBoundingClientRect() ?? cardRect;
		const target = columns.find(({ id }) => id === landing?.column);
		const isMoved = target !== undefined && (target.id !== fromColumn || landing?.index !== target.startIndex);
		cleanup(true);
		options.onPutDown();
		if (landing !== null && isMoved) options.onDrop(dropped(card, landing, target.cards, releaseRect));
	};

	const putBack = (): void => {
		if (finished) return;
		const wasActive = active;
		cleanup(wasActive);
		if (wasActive) options.onPutDown();
	};

	const onCancelEvent = (ev: PointerEvent): void => {
		if (ev.pointerId === pointerId) putBack();
	};

	const onKeyDown = (ev: KeyboardEvent): void => {
		if (!active || ev.key !== "Escape") return;
		ev.preventDefault();
		putBack();
	};

	window.addEventListener("pointermove", onMove);
	window.addEventListener("pointerup", onUp);
	window.addEventListener("pointercancel", onCancelEvent);
	window.addEventListener("touchmove", onTouchMove, { passive: false });
	document.addEventListener("contextmenu", onContextMenu, true);
	root.addEventListener("keydown", onKeyDown, true);
	root.closest<HTMLElement>("[data-jb-board]")?.addEventListener("keydown", onKeyDown, true);

	if (isTouch) {
		holdTimer = setTimeout(() => {
			holdTimer = null;
			if (!finished && !active) begin();
		}, TOUCH_HOLD_MS);
	}

	return putBack;
}
