// Fine-grained Svelte 5 reactive primitives for route props and relative-age text nodes, using standard TS only.

import { createSubscriber } from "svelte/reactivity";

/** How often relative age words ("25m ago") check whether their text changed while the tab is visible. */
const CLOCK_TICK_MS = 30_000;

/** A reactive single-value box that updates mounted Svelte components in place without unmounting them. */
export function box<T>(initial: T): { value: T } {
	let current = initial;
	let notify: (() => void) | undefined;
	const subscribe = createSubscriber((update) => {
		notify = update;
		return () => {
			notify = undefined;
		};
	});
	return {
		get value() {
			subscribe();
			return current;
		},
		set value(next: T) {
			if (Object.is(current, next)) return;
			current = next;
			notify?.();
		},
	};
}

let nowMs = Date.now();
let ticking = false;

const subscribeClock = createSubscriber((update) => {
	let timer: ReturnType<typeof setInterval> | undefined;
	const tickNow = () => {
		nowMs = Date.now();
		update();
	};
	const start = () => {
		if (timer !== undefined || document.hidden) return;
		nowMs = Date.now();
		ticking = true;
		timer = setInterval(tickNow, CLOCK_TICK_MS);
	};
	const stop = () => {
		ticking = false;
		if (timer === undefined) return;
		clearInterval(timer);
		timer = undefined;
	};
	const onVisibility = () => {
		if (document.hidden) stop();
		else {
			tickNow();
			start();
		}
	};
	document.addEventListener("visibilitychange", onVisibility);
	start();
	return () => {
		stop();
		document.removeEventListener("visibilitychange", onVisibility);
	};
});

/**
 * Current wall time in ms for `formatAge` / `formatCompactAge`. Only the individual text effects reading it
 * re-evaluate on each tick, and Svelte skips DOM writes whenever the formatted word did not change.
 */
export function currentNow(): number {
	if (!ticking) nowMs = Date.now();
	subscribeClock();
	return nowMs;
}
