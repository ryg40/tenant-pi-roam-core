// Favorites: whole role sets that an owner keeps to use in any space.

import { UNNAMED } from "./harnesses.ts";
import type { Choice, RoleSet } from "./own.ts";

/** The most favorites, as in Herdr (`MAX_FAVORITES`). */
export const MAX_FAVORITES = 20;

/** Whether two sets are the same. */
export function sameSet(a: RoleSet, b: RoleSet): boolean {
	return (
		sameChoice(a.coordinator, b.coordinator) &&
		sameChoice(a.researcher, b.researcher) &&
		sameChoice(a.worker, b.worker) &&
		a.reviewers.length === b.reviewers.length &&
		a.reviewers.every((reviewer, at) => sameChoice(reviewer, b.reviewers[at]!))
	);
}

function sameChoice(a: Choice | null, b: Choice | null): boolean {
	return a === null || b === null ? a === b : a.model === b.model && a.level === b.level;
}

/** Whether no role of the set has a model. Such a set is no favorite. */
export const isEmptySet = ({ coordinator, researcher, worker, reviewers }: RoleSet) =>
	coordinator === null && researcher === null && worker === null && reviewers.length === 0;

/** A set in one short line, as Herdr writes it: `C <model> high | W <model> | Rv <model> medium + <model>`. */
export function lineOfSet({ coordinator, researcher, worker, reviewers }: RoleSet): string {
	const word = ({ model, level }: Choice) => {
		const [harness, ...name] = model.split("/").slice(model.startsWith("table/") ? 1 : 0);
		const short = UNNAMED.has(harness!) ? name.join("/") : [harness, ...name].join("/");
		return level === null ? short : `${short} ${level}`;
	};
	const part = (letter: string, choices: readonly (Choice | null)[]) => {
		const words = choices.filter((choice) => choice !== null).map(word);
		return words.length === 0 ? [] : [`${letter} ${words.join(" + ")}`];
	};
	return [part("C", [coordinator]), part("R", [researcher]), part("W", [worker]), part("Rv", reviewers)]
		.flat()
		.join(" | ");
}
