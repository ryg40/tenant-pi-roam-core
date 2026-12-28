// Tracks which stored pages arrived on a full store read after a prior full read: never the first full read, never a
// page restored from the archive, never an unopenable slug, and never the first full read after a failure.

import { ARRIVALS_MAX, type Arrival, type Arrivals, NO_ARRIVALS, SLUG_PATTERN, type StoredPage } from "./own.ts";

/** Tracks store reads on the server and yields `Arrivals` updates for `UnopenedPages`. */
export class ArrivalTracker {
	/** Slugs seen since the last failure (live and archived); names are only added until a failed read resets it. */
	#known: Set<string> | null = null;
	#seq = 0;

	/**
	 * Records one complete store read and returns the next `Arrivals` value when the baseline is established or new
	 * pages arrived, or `undefined` when nothing new arrived after an established baseline.
	 */
	onRead(pages: readonly StoredPage[], unopened: readonly string[] | null, now = Date.now()): Arrivals | undefined {
		if (this.#known === null) {
			this.#known = new Set(pages.map((page) => page.slug));
			this.#seq = Math.max(this.#seq + 1, now);
			return { seq: this.#seq, items: [] };
		}
		const unopenedSet = unopened === null ? null : new Set(unopened);
		const items: Arrival[] = [];
		for (const page of pages) {
			const seen = this.#known.has(page.slug);
			this.#known.add(page.slug);
			if (seen || items.length >= ARRIVALS_MAX) continue;
			if (page.archived || page.moveId !== "" || !SLUG_PATTERN.test(page.slug)) continue;
			if (unopenedSet !== null && !unopenedSet.has(page.slug)) continue;
			items.push({ slug: page.slug, title: page.title, repo: page.repo });
		}
		if (items.length === 0) return undefined;
		this.#seq = Math.max(this.#seq + 1, now);
		return { seq: this.#seq, items };
	}

	/** Resets the known slugs after a failed read so the next full read acts as a first one again. */
	onFailure(): Arrivals {
		this.#known = null;
		return NO_ARRIVALS;
	}
}
