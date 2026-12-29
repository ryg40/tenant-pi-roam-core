// FLIP card flights (in the ghost layer across columns so nothing clips them) and filter fade-out exits.

/** The reason a card moved, choosing the duration and curve from design.md. */
export type FlightKind = "settle" | "revert" | "remote" | "reorder";

/** Visual snapshot of a mounted card taken right before a filter commit. */
export type CardSnapshot = {
	readonly rect: DOMRect;
	readonly el: HTMLElement;
};

type ActiveFlight = {
	readonly animation: Animation;
	readonly clone: HTMLElement | null;
	readonly element: HTMLElement;
};

const FLIGHTS: Readonly<Record<FlightKind, { readonly duration: number; readonly easing: string }>> = {
	settle: { duration: 180, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
	revert: { duration: 360, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
	remote: { duration: 500, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
	reorder: { duration: 160, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
};

const EXIT_MS = 120;
const REDUCED_MS = 100;
const MAX_EXIT_GHOSTS = 40;

const active = new WeakMap<Element, ActiveFlight>();

/** Whether the reader asks for reduced motion. */
export function prefersReducedMotion(): boolean {
	return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Reads the viewport rectangles of every mounted card inside `root`. */
export function measureCardRects(root: HTMLElement): Map<string, DOMRect> {
	const rects = new Map<string, DOMRect>();
	for (const element of root.querySelectorAll<HTMLElement>("[data-jb-card]")) {
		const key = element.dataset.jbCard;
		if (key !== undefined) rects.set(key, element.getBoundingClientRect());
	}
	return rects;
}

/** Captures viewport rectangles and element references for cards before a filter removes some of them. */
export function measureCardSnapshots(root: HTMLElement): Map<string, CardSnapshot> {
	const snapshots = new Map<string, CardSnapshot>();
	for (const el of root.querySelectorAll<HTMLElement>("[data-jb-card]")) {
		const key = el.dataset.jbCard;
		if (key !== undefined) snapshots.set(key, { rect: el.getBoundingClientRect(), el });
	}
	return snapshots;
}

/** Stops any in-progress flight on `element`, removing its ghost copy and restoring its visibility. */
function stopFlight(element: HTMLElement): void {
	const prior = active.get(element);
	if (prior === undefined) return;
	active.delete(element);
	prior.animation.cancel();
	prior.clone?.remove();
	if (prior.clone !== null) element.style.opacity = "";
}

/** Plays FLIP flights; card drops, reverts, remote moves, and cross-column flights run above columns in `ghostLayer`. */
export function playCardFlights(
	root: HTMLElement,
	ghostLayer: HTMLElement | null,
	prev: ReadonlyMap<string, DOMRect>,
	kinds: ReadonlyMap<string, FlightKind>,
	fallback: FlightKind = "reorder",
	flightClass?: string,
): void {
	const reduced = prefersReducedMotion();
	const entries: { readonly element: HTMLElement; readonly key: string; readonly after: DOMRect }[] = [];
	for (const element of root.querySelectorAll<HTMLElement>("[data-jb-card]")) {
		const key = element.dataset.jbCard;
		if (key === undefined) continue;
		entries.push({ element, key, after: element.getBoundingClientRect() });
	}
	for (const { element, key, after } of entries) {
		const before = prev.get(key);
		if (before === undefined) continue;
		const dx = before.left - after.left;
		const dy = before.top - after.top;
		if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
		stopFlight(element);
		const kind = kinds.get(key) ?? fallback;
		if (reduced) {
			const animation = element.animate([{ opacity: 0.4 }, { opacity: 1 }], {
				duration: REDUCED_MS,
				easing: "ease-out",
			});
			trackFlight(element, animation, null);
			continue;
		}
		// Columns clip overflow, so drop, revert, remote, and sideways flights run as a copy inside the fixed ghost layer.
		const useGhost =
			ghostLayer !== null && (kind === "settle" || kind === "revert" || kind === "remote" || Math.abs(dx) > 4);
		if (useGhost) {
			const clone = makeFlightClone(element, after, flightClass);
			ghostLayer.appendChild(clone);
			element.style.opacity = "0";
			const animation = clone.animate(
				[{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
				FLIGHTS[kind],
			);
			trackFlight(element, animation, clone);
			continue;
		}
		const animation = element.animate(
			[{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
			FLIGHTS[kind],
		);
		trackFlight(element, animation, null);
	}
}

function makeFlightClone(element: HTMLElement, after: DOMRect, flightClass?: string): HTMLElement {
	const clone = element.cloneNode(true) as HTMLElement;
	delete clone.dataset.jbCard;
	delete clone.dataset.jbDraggingSource;
	for (const inner of clone.querySelectorAll<HTMLElement>("[data-jb-card]")) delete inner.dataset.jbCard;
	for (const inner of clone.querySelectorAll<HTMLElement>("[data-jb-card-trigger]")) {
		delete inner.dataset.jbCardTrigger;
		inner.setAttribute("tabindex", "-1");
	}
	clone.dataset.jbFlight = "true";
	clone.setAttribute("aria-hidden", "true");
	if (flightClass !== undefined) clone.classList.add(flightClass);
	clone.style.position = "fixed";
	clone.style.left = `${after.left}px`;
	clone.style.top = `${after.top}px`;
	clone.style.width = `${after.width}px`;
	clone.style.height = `${after.height}px`;
	clone.style.margin = "0";
	clone.style.visibility = "visible";
	clone.style.pointerEvents = "none";
	return clone;
}

function trackFlight(element: HTMLElement, animation: Animation, clone: HTMLElement | null): void {
	const flight: ActiveFlight = { animation, clone, element };
	active.set(element, flight);
	const done = () => {
		if (active.get(element) !== flight) return;
		active.delete(element);
		clone?.remove();
		if (clone !== null) element.style.opacity = "";
	};
	animation.addEventListener("finish", done);
	animation.addEventListener("cancel", done);
}

/** Fades out cards removed by a filter at their previous viewport positions without keeping them in layout. */
export function playFilterExits(
	layer: HTMLElement,
	clipTo: HTMLElement | null,
	prev: ReadonlyMap<string, CardSnapshot>,
	presentKeys: ReadonlySet<string>,
): void {
	const duration = prefersReducedMotion() ? REDUCED_MS : EXIT_MS;
	const bounds = clipTo?.getBoundingClientRect() ?? null;
	if (bounds !== null) {
		layer.style.left = `${bounds.left}px`;
		layer.style.top = `${bounds.top}px`;
		layer.style.width = `${bounds.width}px`;
		layer.style.height = `${bounds.height}px`;
	}
	let count = 0;
	for (const [key, { rect, el }] of prev) {
		if (presentKeys.has(key)) continue;
		if (count >= MAX_EXIT_GHOSTS) break;
		if (rect.width === 0 || rect.height === 0) continue;
		// Skip cards scrolled completely outside the board viewport so large filtered boards stay cheap.
		const topEdge = bounds?.top ?? 0;
		const bottomEdge = bounds?.bottom ?? window.innerHeight;
		const leftEdge = bounds?.left ?? 0;
		const rightEdge = bounds?.right ?? window.innerWidth;
		if (rect.bottom < topEdge || rect.top > bottomEdge || rect.right < leftEdge || rect.left > rightEdge) {
			continue;
		}
		const clone = el.cloneNode(true) as HTMLElement;
		delete clone.dataset.jbCard;
		for (const inner of clone.querySelectorAll<HTMLElement>("[data-jb-card]")) delete inner.dataset.jbCard;
		clone.dataset.jbExiting = "true";
		clone.setAttribute("aria-hidden", "true");
		clone.style.position = "absolute";
		clone.style.left = `${rect.left - leftEdge}px`;
		clone.style.top = `${rect.top - topEdge}px`;
		clone.style.width = `${rect.width}px`;
		clone.style.height = `${rect.height}px`;
		clone.style.margin = "0";
		clone.style.pointerEvents = "none";
		layer.appendChild(clone);
		const animation = clone.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration,
			easing: "ease-out",
			fill: "forwards",
		});
		const remove = () => clone.remove();
		animation.addEventListener("finish", remove);
		animation.addEventListener("cancel", remove);
		count += 1;
	}
}
