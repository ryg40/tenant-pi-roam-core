// JQL builders for board reads, incremental change checks and searches by words.

/** The base JQL for a board's issues; empty for sprint boards. */
export function boardJql(style: "sprints" | "flow", doneDays: number, useUpdatedFallback: boolean): string {
	if (style === "sprints") return "";
	return useUpdatedFallback
		? `updated >= -${doneDays}d`
		: `statusCategory != Done OR statusCategoryChangedDate >= -${doneDays}d`;
}

/** Adds an `updated >= "-<minutes>m"` filter (with a two-minute overlap) to `baseJql`. */
export function changedJql(baseJql: string, sinceMs: number): string {
	const minutes = Math.max(0, Math.ceil((Date.now() - sinceMs) / 60_000)) + 2;
	const filter = `updated >= "-${minutes}m"`;
	return baseJql === "" ? filter : `(${baseJql}) AND ${filter}`;
}

/** The most words that a search for any of them takes. */
const WORDS_MAX = 6;

/** Words that say little. */
const COMMON = new Set(
	(
		"about after an and are as at be but by can does for from has have if in into is it not of on or that the then this to " +
		"we when with"
	).split(" "),
);

/**
 * The search for all or any of the words of `text` in `field`; `undefined`: it has none that says something. Only letters
 * and digits go in, so no text can end the query. For `any` only the longest words go: they say the most.
 */
export function wordsJql(field: "summary" | "text", text: string, match: "all" | "any"): string | undefined {
	const all = new Set((text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((word) => !COMMON.has(word)));
	const words = match === "all" ? [...all] : [...all].sort((a, b) => b.length - a.length).slice(0, WORDS_MAX);
	if (words.length === 0) return undefined;
	const parts = words.map((word) => `${field} ~ "${word}*"`);
	return `(${parts.join(match === "all" ? " AND " : " OR ")})`;
}
