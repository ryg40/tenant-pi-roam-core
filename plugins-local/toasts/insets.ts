// Viewport insets for the toast stack: below the title bar or corner button, and left of a visible right rail.
// Mounted only while a toast is shown, so at rest this plugin holds zero listeners or observers.

import { useScreenId } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useLayoutEffect, useState } from "react";

const ZERO = { top: 0, right: 0 } as const;
const MIN_ROOM_REM = 15;
const RAIL_ATTRS = ["data-hc-right-rail", "data-over", "hidden"];
const FRAME_ATTRS = ["data-area", "data-frame", "data-bar"];
const ROOT_ATTRS = ["style"];

/** Measures chrome and right-rail insets while mounted, holding position steady across a pointer press and click. */
export function useToastInsets(regionRef: RefObject<HTMLElement | null>) {
	const screenId = useScreenId();
	const [insets, setInsets] = useState<{ readonly top: number; readonly right: number }>(ZERO);

	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure and re-bind shell observers on screen change.
	useLayoutEffect(() => {
		let frame = 0;
		let frozen = false;
		let endPress: AbortController | null = null;
		let resized: readonly Element[] = [];
		let mutated: readonly Element[] = [];
		const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => schedule());
		const mutationObserver = new MutationObserver(() => schedule());

		const measure = () => {
			if (frozen) return;
			const { top, right, targets, parents, rail, frameEl } = readInsets();
			if (resizeObserver !== undefined)
				resized = syncTargets(resizeObserver, resized, targets, (el) => resizeObserver.observe(el));
			// One observer watches root text size, rail/frame attributes, and non-subtree childList on shell parents.
			const root = document.documentElement;
			mutated = syncTargets(mutationObserver, mutated, unique([root, rail, frameEl, ...parents]), (el) => {
				const attrs =
					el === root ? ROOT_ATTRS : el === rail ? RAIL_ATTRS : el === frameEl ? FRAME_ATTRS : undefined;
				mutationObserver.observe(el, {
					childList: parents.includes(el),
					...(attrs !== undefined ? { attributes: true, attributeFilter: attrs } : {}),
				});
			});
			setInsets((prev) => (prev.top === top && prev.right === right ? prev : { top, right }));
		};

		const schedule = () => {
			if (frame !== 0 || frozen) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				measure();
			});
		};

		const release = () => {
			endPress?.abort();
			endPress = null;
			// Unfreeze on the next frame so the click following pointerup still hits the unmoved button.
			if (frame === 0) {
				frame = requestAnimationFrame(() => {
					frame = 0;
					frozen = false;
					measure();
				});
			}
		};

		const freeze = () => {
			cancelAnimationFrame(frame);
			frame = 0;
			frozen = true;
			if (endPress !== null) return;
			endPress = new AbortController();
			const { signal } = endPress;
			window.addEventListener("pointerup", release, { capture: true, signal });
			window.addEventListener("pointercancel", release, { capture: true, signal });
			window.addEventListener("blur", release, { signal });
		};

		const region = regionRef.current;
		measure();
		region?.addEventListener("pointerdown", freeze, true);
		window.addEventListener("resize", schedule);
		return () => {
			cancelAnimationFrame(frame);
			endPress?.abort();
			resizeObserver?.disconnect();
			mutationObserver.disconnect();
			region?.removeEventListener("pointerdown", freeze, true);
			window.removeEventListener("resize", schedule);
		};
	}, [regionRef, screenId]);

	return insets;
}

function unique(list: readonly (Element | null)[]): readonly Element[] {
	return list.filter((el, i, all): el is Element => el !== null && all.indexOf(el) === i);
}

function syncTargets(
	observer: { disconnect(): void },
	prev: readonly Element[],
	next: readonly Element[],
	observe: (el: Element) => void,
): readonly Element[] {
	if (prev.length === next.length && prev.every((el, i) => el === next[i])) return prev;
	observer.disconnect();
	for (const el of next) observe(el);
	return next;
}

function readInsets() {
	const bar = document.querySelector("header[data-title-bar]");
	const corner = document.querySelector("[data-corner-button]");
	const rail = document.querySelector("[data-hc-right-rail]");
	const panel = rail?.firstElementChild ?? null;
	const bottomOf = (el: Element | null) => {
		const r = el?.getBoundingClientRect();
		return r && r.height > 0 && r.bottom > 0 ? Math.ceil(r.bottom) : 0;
	};
	const top = Math.max(bottomOf(bar), bottomOf(corner));

	let right = 0;
	// Reserve room for any visible right rail, open or folded, so its toggle strip and badge stay clear.
	if (rail !== null && !rail.hasAttribute("hidden")) {
		const viewport = window.innerWidth;
		const box = rail.getBoundingClientRect();
		if (box.height > 0 && viewport - box.right <= 4) {
			const panelBox = panel?.getBoundingClientRect();
			// An overlaid open rail keeps `<aside>` at folded width while its inner panel spans the open width.
			const left =
				panelBox && panelBox.height > 0 && viewport - panelBox.right <= 4 && panelBox.left < box.left
					? panelBox.left
					: box.left;
			const width = Math.max(0, Math.ceil(viewport - left));
			const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
			if (viewport - width >= MIN_ROOM_REM * rem) right = width;
		}
	}

	const frameEl = document.querySelector("[data-frame]");
	const mainEl = frameEl?.querySelector(":scope > main") ?? document.querySelector("main");
	const scopeEl = mainEl?.firstElementChild ?? null;
	const parents = unique([frameEl, mainEl, scopeEl, scopeEl?.firstElementChild ?? null, rail?.parentElement ?? null]);
	return { top, right, targets: unique([bar, corner, rail, panel]), parents, rail, frameEl };
}
