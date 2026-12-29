// Move a space within one machine, by pointer or keyboard, in either rail.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type KeyboardEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { messages } from "./messages.ts";
import type { Machine, Space } from "./own.ts";
import { isPrimaryMouse, PRESSING_ATTR } from "./press.ts";
import { DRAG_START, type DragStart, followRowDrag } from "./row-drag.ts";

/** One machine's list, in the order shown, without Commandr. */
export type SpaceDrag = {
	readonly spaces: readonly Space[];
	readonly current: boolean;
	readonly open: boolean;
	readonly onMoveSpace: (machine: string | null, space: string, before: string | null) => void;
	/** `null`: this computer. */
	readonly machine: Machine | null;
};

/** Active drag inside one machine: `id` is dragged; `target` is where it lands, or `undefined` when dropping changes nothing. */
type DragState = {
	readonly id: string;
	readonly target: { readonly before: string | null } | undefined;
};

/** Fallback row height in px when layout boxes are zero (for example headless tests); half is the vertical drag threshold. */
const ROW_FALLBACK_HEIGHT = 24;

/** Attach `listRef` to the list, `data-hc-space` to each row and `data-hc-space-handle` to each handle, both with its id. */
export function useSpaceDrag({ spaces, current, open, onMoveSpace, machine }: SpaceDrag) {
	const { t } = useMessages(messages);
	const listRef = useRef<HTMLDivElement>(null);
	const [drag, setDrag] = useState<DragState>();
	const [said, setSaid] = useState("");
	const stopDrag = useRef<() => void>(undefined);
	const draggingRef = useRef<string>(undefined);
	const focusNext = useRef<string>(undefined);
	const focusedHandle = useRef<{ readonly id: string; readonly element: HTMLElement; readonly window: string | null }>(
		undefined,
	);
	useEffect(() => () => stopDrag.current?.(), []);
	useEffect(() => {
		const activeId = draggingRef.current;
		if (
			current &&
			open &&
			(activeId === undefined || (spaces.length >= 2 && spaces.some((one) => one.id === activeId)))
		)
			return;
		stopDrag.current?.();
		stopDrag.current = undefined;
		draggingRef.current = undefined;
		setDrag(undefined);
	}, [current, open, spaces]);
	useEffect(() => {
		const list = listRef.current;
		if (!open || list === null) {
			focusedHandle.current = undefined;
			return;
		}
		const onFocusIn = (event: FocusEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement && target.dataset.hcSpaceHandle !== undefined) {
				focusedHandle.current = {
					id: target.dataset.hcSpaceHandle,
					element: target,
					window: target.closest("[data-hc-window]")?.getAttribute("data-hc-window") ?? null,
				};
			} else {
				focusedHandle.current = undefined;
			}
		};
		const onFocusOut = (event: FocusEvent) => {
			if (event.relatedTarget !== null) {
				focusedHandle.current = undefined;
				return;
			}
			// Keep the record through a synchronous reorder commit; clear once the turn ends if focus stayed on body.
			queueMicrotask(() => {
				if (document.activeElement === document.body || document.activeElement === null)
					focusedHandle.current = undefined;
			});
		};
		list.addEventListener("focusin", onFocusIn);
		list.addEventListener("focusout", onFocusOut);
		return () => {
			list.removeEventListener("focusin", onFocusIn);
			list.removeEventListener("focusout", onFocusOut);
			focusedHandle.current = undefined;
		};
	}, [open]);
	// Restore handle focus when a reorder (refusal rollback or remote move) blurs the moved node to `document.body`
	// in Chromium, unless the window has switched terminal or a press-to-switch is under way.
	useLayoutEffect(() => {
		const target = focusNext.current;
		if (target !== undefined) {
			focusNext.current = undefined;
			const handles = listRef.current?.querySelectorAll<HTMLElement>("[data-hc-space-handle]") ?? [];
			[...handles].find((one) => one.dataset.hcSpaceHandle === target)?.focus({ preventScroll: false });
			return;
		}
		const saved = focusedHandle.current;
		if (saved === undefined) return;
		const currentWindow = listRef.current?.closest("[data-hc-window]")?.getAttribute("data-hc-window") ?? null;
		if (
			!spaces.some((one) => one.id === saved.id) ||
			!saved.element.isConnected ||
			!listRef.current?.contains(saved.element) ||
			currentWindow !== saved.window
		) {
			focusedHandle.current = undefined;
			return;
		}
		if (
			(document.activeElement === document.body || document.activeElement === null) &&
			document.querySelector(`[${PRESSING_ATTR}]`) === null
		) {
			saved.element.focus({ preventScroll: true });
		}
	}, [spaces]);
	const move = (spaceId: string, before: string | null) => {
		const at = spaces.findIndex((one) => one.id === spaceId);
		if (at < 0 || before === spaceId || before === (spaces[at + 1]?.id ?? null)) return;
		const others = spaces.filter((one) => one.id !== spaceId);
		const place = before === null ? others.length : others.findIndex((one) => one.id === before);
		if (place < 0) return;
		onMoveSpace(machine?.name ?? null, spaceId, before);
		setSaid(t("spaceMoved", { space: spaces[at]!.name, place: place + 1, count: spaces.length }));
	};
	// A space can come or go during a drag.
	const latestRef = useRef({ current, spaces, move });
	useLayoutEffect(() => {
		latestRef.current = { current, spaces, move };
	});
	const onDrag = useCallback((event: PointerEvent, spaceId: string, from: "handle" | "row") => {
		const { current: isCurrent, spaces: list } = latestRef.current;
		if (!isCurrent || event.button !== 0 || list.length < 2) return;
		if (from === "row") {
			if (event.pointerType !== "mouse" || !isPrimaryMouse(event)) return;
		} else if (event.pointerType !== "touch") {
			// Keep mouse drags from selecting text or taking keyboard focus from a terminal.
			event.preventDefault();
		}
		const container = listRef.current;
		const scroller =
			container?.closest("[data-hc-spaces-scroller], [data-coding-rail-scroll]") ?? container?.parentElement;
		if (container == null || scroller == null) return;
		const rowHeight = event.currentTarget.getBoundingClientRect().height;
		const start: DragStart =
			from === "row"
				? { kind: "vertical", px: (rowHeight > 0 ? rowHeight : ROW_FALLBACK_HEIGHT) / 2 }
				: { kind: "any", px: DRAG_START };
		let last: DragState | undefined;
		stopDrag.current?.();
		draggingRef.current = spaceId;
		stopDrag.current = followRowDrag(
			event,
			scroller,
			(y) => {
				const next = dragStateAt(container, latestRef.current.spaces, spaceId, y);
				last = next;
				setDrag((prev) => (prev?.id === next.id && prev.target?.before === next.target?.before ? prev : next));
			},
			(dropped) => {
				stopDrag.current = undefined;
				draggingRef.current = undefined;
				setDrag(undefined);
				if (dropped && last?.target !== undefined) latestRef.current.move(last.id, last.target.before);
			},
			start,
		);
	}, []);
	const onStep = useCallback((event: KeyboardEvent, spaceId: string) => {
		const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
		if ((key !== "ArrowUp" && key !== "ArrowDown") || altKey || ctrlKey || metaKey || shiftKey) return;
		event.preventDefault();
		const { current: isCurrent, spaces: list, move: moveNow } = latestRef.current;
		if (!isCurrent) return;
		const at = list.findIndex((one) => one.id === spaceId);
		const to = key === "ArrowUp" ? at - 1 : at + 1;
		if (to < 0 || to >= list.length) return;
		focusNext.current = spaceId;
		moveNow(spaceId, list[key === "ArrowUp" ? to : to + 1]?.id ?? null);
	}, []);
	const canMove = spaces.length > 1;
	return { listRef, drag, said, onDrag, onStep, canMove };
}

/** Where the space `id` lands at the height `y`, among the spaces of its machine only; `target` is `undefined` for a no-op slot. */
function dragStateAt(list: Element, spaces: readonly Space[], id: string, y: number): DragState {
	const rows = list.querySelectorAll<HTMLElement>("[data-hc-space]");
	const before =
		[...rows].find((row) => {
			const { top, height } = row.getBoundingClientRect();
			const space = row.dataset.hcSpace;
			return space !== id && y < top + height / 2 && spaces.some((one) => one.id === space);
		})?.dataset.hcSpace ?? null;
	const at = spaces.findIndex((one) => one.id === id);
	const unchanged = at >= 0 && before === (spaces[at + 1]?.id ?? null);
	return { id, target: unchanged ? undefined : { before } };
}
