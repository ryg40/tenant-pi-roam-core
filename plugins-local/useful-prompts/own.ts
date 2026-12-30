// The stars of a person for the entries: what an owner's page reads and calls. No agent has this object.

import { listOf, method, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { usefulPromptsPlugin } from "./plugin.ts";

/** How many stars an entry can have, lowest first. */
export const STARS = [1, 2, 3, 4] as const;

/** The stars of a rated entry. An entry without a rating has none of these, and no row. */
export const Stars = oneOf(...STARS);

/** The stars of a rated entry. */
export type Stars = Static<typeof Stars>;

/** The name of an entry in `prompts.json`. Another version of the plugin can have other names. */
export const EntryName = str({ min: 1, max: 100 });

/** One rating. */
export const Rating = obj({ name: EntryName, stars: Stars });

/** One rating. */
export type Rating = Static<typeof Rating>;

/** The ratings of the person who holds it, for owners only. */
export const Ratings = usefulPromptsPlugin.remote("ratings", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { ratings: listOf(Rating) },
	methods: {
		/** Gives an entry its stars, in place of the ones it had. */
		rate: method(Rating),
		/** Takes the stars of an entry away. */
		unrate: method(obj({ name: EntryName })),
	},
});
