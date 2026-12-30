// The groups of the list and the order in them, for each choice of "Show by".

import { TOPICS, type Topic, WEIGHTS, type Weight } from "./groups.ts";
import { type Entry, shortName } from "./library.ts";
import type { Stars } from "./own.ts";

/** The choices of "Show by", in the order of the control. */
export const SHOW_BY = ["topic", "weight", "stars", "name"] as const;

/** One of them. */
export type ShowBy = (typeof SHOW_BY)[number];

/** What the entries of a group have in common; `all`: nothing, so the group has no heading. */
export type GroupOf =
	| { readonly kind: "topic"; readonly topic: Topic }
	| { readonly kind: "weight"; readonly weight: Weight }
	| { readonly kind: "stars"; readonly stars: Stars | "unrated" }
	| { readonly kind: "all" };

/** A part of the list. */
export type EntryGroup = { readonly of: GroupOf; readonly entries: readonly Entry[] };

const STARS_FIRST = [4, 3, 2, 1, "unrated"] as const;

/** The entries in their groups, without an empty one. `rated`: the stars by the name of the entry. */
export function groupsOf(
	entries: readonly Entry[],
	showBy: ShowBy,
	rated: ReadonlyMap<string, Stars>,
): readonly EntryGroup[] {
	const starsOf = ({ name }: Entry) => rated.get(name) ?? "unrated";
	// Each one compares two entries. The sort keeps the order of the list where they say nothing.
	const byStars = (a: Entry, b: Entry) => STARS_FIRST.indexOf(starsOf(a)) - STARS_FIRST.indexOf(starsOf(b));
	const byTopic = (a: Entry, b: Entry) => TOPICS.indexOf(a.topic) - TOPICS.indexOf(b.topic);
	const byWeight = (a: Entry, b: Entry) => WEIGHTS.indexOf(a.weight) - WEIGHTS.indexOf(b.weight);
	return groups().filter((group) => group.entries.length > 0);

	function groups(): readonly EntryGroup[] {
		switch (showBy) {
			case "topic": {
				const sorted = entries.toSorted((a, b) => byStars(a, b) || byWeight(a, b));
				return TOPICS.map((topic) => ({
					of: { kind: "topic", topic },
					entries: sorted.filter((entry) => entry.topic === topic),
				}));
			}
			case "weight": {
				const sorted = entries.toSorted((a, b) => byStars(a, b) || byTopic(a, b));
				return WEIGHTS.map((weight) => ({
					of: { kind: "weight", weight },
					entries: sorted.filter((entry) => entry.weight === weight),
				}));
			}
			case "stars": {
				const sorted = entries.toSorted(byTopic);
				return STARS_FIRST.map((stars) => ({
					of: { kind: "stars", stars },
					entries: sorted.filter((entry) => starsOf(entry) === stars),
				}));
			}
			case "name":
				return [
					{
						of: { kind: "all" },
						entries: entries.toSorted((a, b) => shortName(a.title).localeCompare(shortName(b.title), "en")),
					},
				];
			default: {
				const _exhaustive: never = showBy;
				return _exhaustive;
			}
		}
	}
}
