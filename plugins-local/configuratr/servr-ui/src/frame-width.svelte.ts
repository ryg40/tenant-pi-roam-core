// Stands in for Svelte's `MediaQuery` in servr's page without importing `svelte/reactivity` (which pulls in URL
// helpers): tracks the width of `.frame` via `ResizeObserver` and a Svelte 5 `$state` rune.

import { getContext } from "svelte";

/** The key of the frame in the context of the page. */
export const FRAME = Symbol("frame");

export class MediaQuery {
	#current = $state(false);

	constructor(query: string, fallback = false) {
		const most = Number(/^max-width: (\d+)px$/.exec(query)?.[1]);
		if (Number.isNaN(most)) throw new Error(`configuratr: a query that is not known here: ${query}`);
		const frame = getContext<HTMLElement>(FRAME);
		this.#current = frame.clientWidth > 0 ? frame.clientWidth <= most : fallback;
		$effect(() => {
			const update = () => {
				this.#current = frame.clientWidth <= most;
			};
			update();
			const observer = new ResizeObserver(update);
			observer.observe(frame);
			return () => observer.disconnect();
		});
	}

	get current(): boolean {
		return this.#current;
	}
}
