// The filters of the list, and which entries they let through.

import { arr, obj, oneOf, type Static } from "@earendil-works/pi-roam/v1";
import { TOPICS, WEIGHTS } from "./groups.ts";
import type { Entry } from "./library.ts";
import type { Stars } from "./own.ts";

/** The choices for the stars, in the order of the popover. A number means so many or more. */
export const STARS_WANTED = ["any", 4, 3, 2, "unrated"] as const;

/** One of them. */
export type StarsWanted = (typeof STARS_WANTED)[number];

/** What the person lets through. No weight and no topic: all of them. */
export const Filter = obj({
	stars: oneOf(...STARS_WANTED),
	weights: arr(oneOf(...WEIGHTS)),
	topics: arr(oneOf(...TOPICS)),
});

/** What the person lets through. */
export type Filter = Static<typeof Filter>;

/** Lets every entry through. */
export const NO_FILTER: Filter = { stars: "any", weights: [], topics: [] };

/** How many choices are on. */
export function countOf({ stars, weights, topics }: Filter): number {
	return (stars === "any" ? 0 : 1) + weights.length + topics.length;
}

/** The entries that `filter` lets through. `rated`: the stars by name; `undefined` while nobody knows them, and then they hide nothing. */
export function filtered(
	entries: readonly Entry[],
	{ stars, weights, topics }: Filter,
	rated: ReadonlyMap<string, Stars> | undefined,
): readonly Entry[] {
	return entries.filter(
		({ name, topic, weight }) =>
			(rated === undefined || hasStars(rated.get(name), stars)) &&
			(weights.length === 0 || weights.includes(weight)) &&
			(topics.length === 0 || topics.includes(topic)),
	);
}

function hasStars(stars: Stars | undefined, wanted: StarsWanted): boolean {
	switch (wanted) {
		case "any":
			return true;
		case "unrated":
			return stars === undefined;
		case 4:
		case 3:
		case 2:
			return stars !== undefined && stars >= wanted;
		default: {
			const _exhaustive: never = wanted;
			return _exhaustive;
		}
	}
}

/** `list` with `one`, or without it when it is there. */
export function toggled<T>(list: readonly T[], one: T): T[] {
	return list.includes(one) ? list.filter((other) => other !== one) : [...list, one];
}
