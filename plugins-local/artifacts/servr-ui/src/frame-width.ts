// Stands in for Svelte's `MediaQuery` in servr's page: the width that counts is the one of the frame, not the window's.

import { getContext } from "svelte";
import { createSubscriber } from "svelte/reactivity";

/** The key of the frame in the context of the page. */
export const FRAME = Symbol("frame");

export class MediaQuery {
	readonly #matches: () => boolean;

	constructor(query: string) {
		const most = Number(/^max-width: (\d+)px$/.exec(query)?.[1]);
		if (Number.isNaN(most)) throw new Error(`artifactr: a query that is not known here: ${query}`);
		const frame = getContext<HTMLElement>(FRAME);
		const subscribe = createSubscriber((update) => {
			const observer = new ResizeObserver(update);
			observer.observe(frame);
			return () => observer.disconnect();
		});
		this.#matches = () => {
			subscribe();
			return frame.clientWidth <= most;
		};
	}

	get current(): boolean {
		return this.#matches();
	}
}
