// JQL builders for board reads and incremental change checks.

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
