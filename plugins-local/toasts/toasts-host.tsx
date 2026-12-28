// Page-wide toast presenter mounted as a `pageHold`.
// While no toast is shown, it renders zero sized elements, runs no timers, and attaches no DOM or navigation listeners.

import { createPortal, slotOf, useHost, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import {
	type ComponentProps,
	type CSSProperties,
	type FocusEvent,
	type PointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { applyFocusHandoff, closeButtonOf, type FocusHandoff, readProtectedIds, restorePriorFocus } from "./focus.ts";
import { useToastInsets } from "./insets.ts";
import { announcementText, EMPTY_LIVE, type LiveRegionState, syncLive } from "./live.ts";
import { messages } from "./messages.ts";
import {
	appendClosedIds,
	ClosedToastIds,
	flushClock,
	markEntered,
	nextDelayMs,
	pauseClock,
	reconcileToasts,
	removeExited,
	restoreStack,
	type StackToast,
	ToastStack,
	type ToastStackState,
} from "./queue.ts";
import { type Toast, ToastItems } from "./slot.ts";
import { ToastCard } from "./toast-card.tsx";
import styles from "./toasts-host.module.css";

const STACK_GAP = 10;
const FALLBACK_HEIGHT = 74;

/** Subscribes to `ToastItems` and renders the top-right stack across every page of Pi Roam. */
export function ToastsHost() {
	const host = useHost();
	const { t } = useMessages(messages);
	const [items, setItems] = usePageSlot(ToastItems);
	const [stack, setStack] = useState<ToastStackState>(() =>
		restoreStack(
			slotOf(host, ToastStack).read(),
			items,
			new Set(slotOf(host, ClosedToastIds).read()),
			performance.now(),
		),
	);
	const [live, setLive] = useState<LiveRegionState>(EMPTY_LIVE);
	const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map());
	const [paused, setPaused] = useState(false);

	const regionRef = useRef<HTMLElement>(null);
	const stackRef = useRef(stack);
	const liveRef = useRef(live);
	const uiRef = useRef({
		pointer: false,
		focus: false,
		hidden: false,
		swipingIds: new Set<string>(),
		priorFocus: null as HTMLElement | null,
		pendingFocusId: null as string | null,
	});

	const announce = useCallback((toast: Toast) => announcementText(toast, t(toast.kind)), [t]);
	const { offsets, totalHeight } = useMemo(() => stackGeometry(stack.shown, heights), [stack.shown, heights]);
	const offsetsRef = useRef(offsets);
	useLayoutEffect(() => {
		offsetsRef.current = offsets;
	}, [offsets]);

	const syncPaused = useCallback(() => {
		const ui = uiRef.current;
		setPaused(ui.pointer || ui.focus || ui.swipingIds.size > 0 || ui.hidden);
	}, []);

	const saveStack = useCallback(
		(next: ToastStackState) => {
			stackRef.current = next;
			slotOf(host, ToastStack).set(next);
		},
		[host],
	);

	const commitStack = useCallback(
		(next: ToastStackState) => {
			if (next === stackRef.current) return;
			saveStack(next);
			setStack(next);
		},
		[saveStack],
	);

	// One path for arrivals, updates, closes, timer expiry, waiting expiry, live announcements, focus, and persistence.
	const sync = useCallback(
		(focusMode: FocusHandoff, closingIds: readonly string[] = []) => {
			const itemsNow = slotOf(host, ToastItems).read();
			const saved = stackRef.current;
			if (closingIds.length === 0 && itemsNow.length === 0 && saved.shown.length === 0 && saved.waiting.length === 0)
				return;
			const closedSlot = slotOf(host, ClosedToastIds);
			const prevClosed = closedSlot.read();
			let closedList = closingIds.length > 0 ? appendClosedIds(prevClosed, closingIds) : prevClosed;
			const closed = new Set(closedList);
			const current = flushClock(saved, performance.now());
			const protectedIds = readProtectedIds(regionRef.current, uiRef.current.swipingIds);
			const result = reconcileToasts(current, itemsNow, closed, offsetsRef.current, protectedIds);
			if (result.expiredWaiting.length > 0) closedList = appendClosedIds(closedList, result.expiredWaiting);
			if (closedList !== prevClosed) closedSlot.set(closedList);

			const synced = syncLive(liveRef.current, result.state, announce);
			applyFocusHandoff(regionRef.current, current.shown, synced.state.shown, focusMode, uiRef.current);
			syncPaused();
			if (synced.live !== liveRef.current) {
				liveRef.current = synced.live;
				setLive(synced.live);
			}
			if (synced.state !== current) commitStack(synced.state);
			else if (current !== saved) saveStack(current);
			if (result.prune)
				setItems((now) => pruneToastItems(now, result.expiredWaiting.length > 0 ? new Set(closedList) : closed));
		},
		[announce, commitStack, host, saveStack, setItems, syncPaused],
	);

	// Reconcile incoming `ToastItems` without re-running for local `stack` state transitions.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `items` triggers reconcile; `sync` reads latest slot value.
	useEffect(() => sync("handoff"), [items, sync]);

	// Reset region interaction flags when empty; otherwise finish focus handoff and drop stale focus after unmounts.
	useLayoutEffect(() => {
		const ui = uiRef.current;
		if (stack.shown.length === 0) {
			ui.pointer = ui.focus = false;
			ui.swipingIds.clear();
			ui.priorFocus = ui.pendingFocusId = null;
			syncPaused();
			return;
		}
		const targetId = ui.pendingFocusId;
		if (targetId !== null) {
			ui.pendingFocusId = null;
			const control = stack.shown.some((e) => !e.exiting && e.toast.id === targetId)
				? closeButtonOf(regionRef.current, targetId)
				: null;
			if (control !== null) control.focus();
			else restorePriorFocus(regionRef.current, ui);
		}
		if (ui.focus && !regionRef.current?.contains(document.activeElement)) {
			ui.focus = false;
			ui.priorFocus = null;
			syncPaused();
		}
	}, [stack.shown, syncPaused]);

	// Flip newly mounted toasts from `entering` to `open` after the first painted frame so CSS transitions run.
	const hasEntering = stack.shown.some((e) => !e.entered && !e.exiting);
	useEffect(() => {
		if (!hasEntering) return;
		let second = 0;
		const first = requestAnimationFrame(() => {
			second = requestAnimationFrame(() => commitStack(markEntered(stackRef.current)));
		});
		return () => {
			cancelAnimationFrame(first);
			cancelAnimationFrame(second);
		};
	}, [commitStack, hasEntering]);

	const hasTimed = nextDelayMs(stack) !== null;
	useEffect(() => {
		if (!hasTimed) return;
		const onVisibility = () => {
			uiRef.current.hidden = document.visibilityState === "hidden";
			syncPaused();
		};
		onVisibility();
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			document.removeEventListener("visibilitychange", onVisibility);
			uiRef.current.hidden = false;
			syncPaused();
		};
	}, [hasTimed, syncPaused]);

	// Single monotonic timer across active shown and waiting toasts; cleanup flushes exact remaining time across apply.
	useEffect(() => {
		if (nextDelayMs(stack) === null || paused || document.visibilityState === "hidden") {
			saveStack(pauseClock(stackRef.current, performance.now()));
			return;
		}
		const now = performance.now();
		saveStack(flushClock({ ...stackRef.current, runningSince: stackRef.current.runningSince ?? now }, now));
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			const delay = nextDelayMs(stackRef.current);
			if (delay === null) return;
			timer = setTimeout(() => {
				const ticked = flushClock(stackRef.current, performance.now());
				saveStack(ticked);
				const expired = ticked.shown.filter((e) => !e.exiting && (e.remainingMs ?? 1) <= 0).map((e) => e.toast.id);
				if (expired.length > 0 || ticked.waiting.some((e) => (e.waitMs ?? 1) <= 0)) sync("handoff", expired);
				else schedule();
			}, delay);
		};
		schedule();
		return () => {
			clearTimeout(timer);
			saveStack(pauseClock(stackRef.current, performance.now()));
		};
	}, [paused, saveStack, stack, sync]);

	const handleHeight = useCallback((id: string, height: number) => {
		setHeights((prev) => (prev.get(id) === height ? prev : new Map(prev).set(id, height)));
	}, []);

	const handleExited = useCallback(
		(id: string) => {
			commitStack(removeExited(stackRef.current, id));
			setHeights((prev) => (prev.has(id) ? new Map([...prev].filter(([k]) => k !== id)) : prev));
		},
		[commitStack],
	);

	const handleSwipingChange = useCallback(
		(id: string, swiping: boolean) => {
			uiRef.current.swipingIds[swiping ? "add" : "delete"](id);
			syncPaused();
		},
		[syncPaused],
	);

	const setPointer = (on: boolean) => (event: PointerEvent<HTMLElement>) => {
		if (event.pointerType === "touch") return;
		uiRef.current.pointer = on;
		syncPaused();
	};

	const handleFocus = (event: FocusEvent<HTMLElement>) => {
		uiRef.current.focus = true;
		syncPaused();
		const related = event.relatedTarget;
		if (related instanceof HTMLElement && related !== document.body && !regionRef.current?.contains(related))
			uiRef.current.priorFocus = related;
	};

	const handleBlur = (event: FocusEvent<HTMLElement>) => {
		if (uiRef.current.pendingFocusId !== null) return;
		const related = event.relatedTarget;
		if (!(related instanceof Node) || !event.currentTarget.contains(related)) {
			uiRef.current.focus = false;
			if (related !== null || document.hasFocus()) uiRef.current.priorFocus = null;
			syncPaused();
		}
	};

	return (
		<>
			<output
				aria-atomic="false"
				aria-live="polite"
				aria-relevant="additions"
				className={styles.live}
				data-tenant-toasts-polite=""
			>
				{live.polite.map((item) => (
					<span key={item.seq}>{item.text}</span>
				))}
			</output>
			<div
				aria-atomic="false"
				aria-live="assertive"
				aria-relevant="additions"
				className={styles.live}
				data-tenant-toasts-assertive=""
				role="alert"
			>
				{live.assertive.map((item) => (
					<span key={item.seq}>{item.text}</span>
				))}
			</div>
			{stack.shown.length > 0 ? (
				<PositionedRegion
					aria-label={t("notifications")}
					className={styles.region}
					data-tenant-toasts=""
					onBlur={handleBlur}
					onFocus={handleFocus}
					onPointerLeave={setPointer(false)}
					onPointerOver={setPointer(true)}
					regionRef={regionRef}
				>
					<ol className={styles.list} style={{ blockSize: `${totalHeight}px` }}>
						{stack.shown.map((entry) => (
							<ToastCard
								entry={entry}
								key={entry.toast.id}
								onClose={(id) => sync("handoff", [id])}
								onExited={handleExited}
								onHeight={handleHeight}
								onOpen={(id) => sync("leave", [id])}
								onSwipingChange={handleSwipingChange}
								y={entry.exiting ? entry.exitY : (offsets.get(entry.toast.id) ?? 0)}
							/>
						))}
					</ol>
					{stack.waiting.length > 0 ? (
						<p className={styles.more} data-toast-more="">
							{t("more", stack.waiting.length)}
						</p>
					) : null}
				</PositionedRegion>
			) : null}
		</>
	);
}

/** Portalled `<section>` mounted only while a toast is shown, so `useToastInsets` attaches nothing at rest. */
function PositionedRegion({
	regionRef,
	...props
}: ComponentProps<"section"> & { readonly regionRef: RefObject<HTMLElement | null> }) {
	const insets = useToastInsets(regionRef);
	const style = { "--toast-top": `${insets.top}px`, "--toast-right": `${insets.right}px` } as CSSProperties;
	return createPortal(<section {...props} ref={regionRef} style={style} />, document.body);
}

function stackGeometry(shown: readonly StackToast[], heights: ReadonlyMap<string, number>) {
	const offsets = new Map<string, number>();
	let cursor = 0;
	let totalHeight = 0;
	for (const { toast, exiting, exitY } of shown) {
		const height = heights.get(toast.id) ?? FALLBACK_HEIGHT;
		const y = exiting ? exitY : cursor;
		if (!exiting) {
			offsets.set(toast.id, cursor);
			cursor += height + STACK_GAP;
		}
		totalHeight = Math.max(totalHeight, y + height);
	}
	return { offsets, totalHeight };
}

function pruneToastItems(now: readonly Toast[], closed: ReadonlySet<string>): readonly Toast[] {
	const last = new Map(now.flatMap((item, i) => (item.id !== "" && !closed.has(item.id) ? [[item.id, i]] : [])));
	const kept = now.filter((item, i) => last.get(item.id) === i);
	return kept.length === now.length ? now : kept;
}
