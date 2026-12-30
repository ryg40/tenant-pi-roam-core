// Which repository a ticket most likely belongs to, and why. Only a proposal: the person sees the reason beside it.

import type { Link, TicketWords } from "./own.ts";

/** A repository that is proposed for a ticket. */
export type Proposal = {
	readonly repository: string;
	readonly because:
		| { readonly kind: "label" | "title" | "text" }
		/** `count` of the `all` issues with a ticket of the same project are in it. */
		| { readonly kind: "pairs"; readonly count: number; readonly all: number };
};

/** The name of a repository without its host and its owner. */
export const shortOf = (repository: string) => repository.slice(repository.lastIndexOf("/") + 1);

/** Whether a pair is one of the Jira `site`, `""` for the demo: another Jira can have the same key. */
export const isAt = (site: string, { url }: Link) => (site === "" ? url === "" : url.startsWith(`${site}/`));

/**
 * The one of `repositories` that the ticket names, else the one with the most of `pairs`, which are those of the same
 * project of Jira. `undefined`: nothing says it, or two say it alike.
 */
export function proposalOf(
	{ labels, title, text }: Pick<TicketWords, "labels" | "title" | "text">,
	repositories: readonly string[],
	pairs: readonly Link[],
): Proposal | undefined {
	const places = { label: labels.join("\n"), title, text };
	for (const kind of ["label", "title", "text"] as const) {
		const named = repositories.filter((repository) => names(places[kind], shortOf(repository)));
		// "shop" stands in "shop-app" too, but there it is no word of its own.
		if (named.length === 1) return { repository: named[0]!, because: { kind } };
		if (named.length > 1) return undefined;
	}
	const counts = [...Map.groupBy(pairs, ({ repository }) => repository)]
		.map(([repository, its]) => ({ repository, count: its.length }))
		.filter(({ repository }) => repositories.includes(repository))
		.sort((a, b) => b.count - a.count);
	const [first, second] = counts;
	if (first === undefined || first.count === second?.count) return undefined;
	const { repository, count } = first;
	return { repository, because: { kind: "pairs", count, all: pairs.length } };
}

/** Whether `name` stands in `text` as a word of its own. */
const names = (text: string, name: string) =>
	new RegExp(`(?<![\\w.-])${name.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&")}(?![\\w-]|\\.\\w)`, "i").test(text);
