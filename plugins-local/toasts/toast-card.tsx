// One toast card: look, keyboard Escape, safe in-page Open link, and horizontal swipe-to-dismiss gesture.

import { ButtonLink, IconButton } from "@earendil-works/elanor-react";
import { CloseSmallIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
} from "react";
import { iconFor } from "./icons.ts";
import { eyebrowText } from "./live.ts";
import { messages } from "./messages.ts";
import type { StackToast } from "./queue.ts";
import styles from "./toast-card.module.css";

const SWIPE_SLOP_PX = 6;
const EXIT_FALLBACK_MS = 450;
const FLICK_VELOCITY = 0.11;
const FLICK_MIN_PX = 12;

type DragState = {
	readonly pointerId: number;
	readonly startX: number;
	readonly startY: number;
	readonly startTime: number;
	readonly width: number;
	swiping: boolean;
	lastDx: number;
};

type Props = {
	readonly entry: StackToast;
	readonly y: number;
	readonly onClose: (id: string) => void;
	readonly onOpen: (id: string) => void;
	readonly onExited: (id: string) => void;
	readonly onHeight: (id: string, height: number) => void;
	readonly onSwipingChange: (id: string, swiping: boolean) => void;
};

function isSafeInPagePath(path: string, origin = location.origin): boolean {
	if (!path.startsWith("/")) return false;
	try {
		return new URL(path, origin).origin === origin;
	} catch {
		// Trust boundary: sender link paths or opaque origins may fail URL parsing.
		return false;
	}
}

/** One toast card in the top-right stack. */
export function ToastCard({ entry, y, onClose, onOpen, onExited, onHeight, onSwipingChange }: Props) {
	const { toast, entered, exiting } = entry;
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const titleId = useId();
	const itemRef = useRef<HTMLLIElement>(null);
	const dragRef = useRef<DragState | null>(null);

	useLayoutEffect(() => {
		const el = itemRef.current;
		if (el === null) return;
		const report = () => {
			if (el.offsetHeight > 0) onHeight(toast.id, el.offsetHeight);
		};
		report();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(report);
		observer.observe(el);
		return () => observer.disconnect();
	}, [onHeight, toast.id]);

	// Cancel any in-flight swipe when exiting or unmounting, and guarantee exit cleanup without `transitionend`.
	useEffect(() => {
		if (!exiting) return () => finishDrag(itemRef.current, dragRef, toast.id, onSwipingChange, "cancel");
		const timer = setTimeout(() => onExited(toast.id), EXIT_FALLBACK_MS);
		return () => clearTimeout(timer);
	}, [exiting, onExited, onSwipingChange, toast.id]);

	const Icon = iconFor(toast.source.icon);
	const eyebrow = eyebrowText(toast, t(toast.kind));
	const body = toast.body?.trim() ?? "";
	const safePath = toast.link !== undefined && isSafeInPagePath(toast.link.path) ? toast.link.path : undefined;
	const openLabel = toast.link?.label?.trim() || t("open");
	const linkSemantic = toast.kind === "done" ? "positive" : toast.kind === "failed" ? "negative" : undefined;

	const activeDrag = (event: PointerEvent<HTMLLIElement>) => {
		const drag = dragRef.current;
		const el = itemRef.current;
		if (drag === null || el === null || drag.pointerId !== event.pointerId) return null;
		if (exiting) {
			finishDrag(el, dragRef, toast.id, onSwipingChange, "cancel");
			return null;
		}
		return { drag, el };
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
		if (event.key !== "Escape" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		event.preventDefault();
		// Keep Escape inside the toast so an underlying modal or sheet stays open; ignore key repeat.
		event.stopPropagation();
		if (!event.repeat) onClose(toast.id);
	};

	const handlePointerDown = (event: PointerEvent<HTMLLIElement>) => {
		const el = itemRef.current;
		if (exiting || el === null || event.button !== 0 || dragRef.current?.swiping) return;
		if (dragRef.current !== null && dragRef.current.pointerId !== event.pointerId) return;
		if (event.target instanceof Element && event.target.closest("button, a") !== null) return;
		dragRef.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			startTime: performance.now(),
			width: el.offsetWidth || 360,
			swiping: false,
			lastDx: 0,
		};
	};

	const handlePointerMove = (event: PointerEvent<HTMLLIElement>) => {
		const active = activeDrag(event);
		if (active === null) return;
		const { drag, el } = active;
		if ((event.buttons & 1) === 0) {
			finishDrag(el, dragRef, toast.id, onSwipingChange, "cancel");
			return;
		}
		const dx = event.clientX - drag.startX;
		const dy = event.clientY - drag.startY;
		if (!drag.swiping) {
			if (Math.abs(dx) < SWIPE_SLOP_PX && Math.abs(dy) < SWIPE_SLOP_PX) return;
			if (Math.abs(dy) > Math.abs(dx)) {
				dragRef.current = null;
				return;
			}
			drag.swiping = true;
			el.setAttribute("data-swiping", "");
			el.setPointerCapture(event.pointerId);
			onSwipingChange(toast.id, true);
		}
		drag.lastDx = dx;
		// Rubber-band left; 1:1 tracking toward the right exit edge directly on the element.
		const offset = dx >= 0 ? dx : -((-dx) ** 0.72);
		el.style.transform = `translate3d(${offset}px, ${y}px, 0)`;
		el.style.opacity = String(dx >= 0 ? Math.max(0.2, 1 - dx / (drag.width * 1.1)) : 1);
	};

	const handlePointerEnd = (event: PointerEvent<HTMLLIElement>) => {
		const active = activeDrag(event);
		if (active === null) return;
		const { drag, el } = active;
		const dx = event.type === "pointerup" ? drag.lastDx : 0;
		const velocity = dx / Math.max(1, performance.now() - drag.startTime);
		const shouldDismiss =
			drag.swiping && (dx >= Math.min(80, drag.width * 0.35) || (dx >= FLICK_MIN_PX && velocity > FLICK_VELOCITY));
		finishDrag(el, dragRef, toast.id, onSwipingChange, shouldDismiss ? "dismiss" : "cancel");
		if (shouldDismiss) onClose(toast.id);
	};

	return (
		<li
			aria-labelledby={titleId}
			className={styles.item}
			data-kind={toast.kind}
			data-state={exiting ? "exiting" : entered ? "open" : "entering"}
			data-toast={toast.id}
			inert={exiting}
			onKeyDown={handleKeyDown}
			onLostPointerCapture={(event) => {
				if (event.target === event.currentTarget) handlePointerEnd(event);
			}}
			onMouseDown={(event) => event.preventDefault()}
			onPointerCancel={handlePointerEnd}
			onPointerDown={handlePointerDown}
			onPointerLeave={(event) => {
				if (dragRef.current?.pointerId === event.pointerId && !dragRef.current.swiping) dragRef.current = null;
			}}
			onPointerMove={handlePointerMove}
			onPointerUp={handlePointerEnd}
			onTransitionEnd={(event) => {
				if (exiting && event.target === event.currentTarget) onExited(toast.id);
			}}
			ref={itemRef}
			style={{ "--toast-y": `${y}px` } as CSSProperties}
		>
			<div className={styles.card}>
				<span aria-hidden="true" className={styles.stripe} />
				<div className={styles.surface}>
					<span aria-hidden="true" className={styles.tile}>
						<Icon />
					</span>
					<div className={styles.copy}>
						<div className={styles.eyebrow}>{eyebrow}</div>
						<div className={styles.title} id={titleId} title={toast.title}>
							{toast.title}
						</div>
						{body === "" ? null : (
							<div className={styles.body} title={body}>
								{body}
							</div>
						)}
					</div>
					<div className={styles.actions}>
						{safePath === undefined ? null : (
							<ButtonLink
								className={styles.open}
								data-toast-open=""
								density="compact"
								hierarchy="primary"
								href={linkHref(safePath)}
								onAuxClick={(event) => {
									if (event.button === 1) onClose(toast.id);
								}}
								onClick={(event) =>
									(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ? onClose : onOpen)(
										toast.id,
									)
								}
								semantic={linkSemantic}
							>
								{openLabel}
							</ButtonLink>
						)}
						<IconButton
							aria-label={t("close")}
							className={styles.close}
							data-toast-close=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => onClose(toast.id)}
							title={t("close")}
						>
							<CloseSmallIcon />
						</IconButton>
					</div>
				</div>
			</div>
		</li>
	);
}

function finishDrag(
	el: HTMLLIElement | null,
	dragRef: RefObject<DragState | null>,
	id: string,
	onSwipingChange: (id: string, swiping: boolean) => void,
	outcome: "cancel" | "dismiss",
): void {
	const drag = dragRef.current;
	if (drag === null) return;
	dragRef.current = null;
	if (!drag.swiping) return;
	onSwipingChange(id, false);
	if (el === null) return;
	if (el.hasPointerCapture(drag.pointerId)) el.releasePointerCapture(drag.pointerId);
	el.removeAttribute("data-swiping");
	// Commit release position with transitions enabled before moving to the target state.
	void el.offsetWidth;
	if (outcome === "dismiss") el.setAttribute("data-state", "exiting");
	el.style.transform = "";
	el.style.opacity = "";
}
