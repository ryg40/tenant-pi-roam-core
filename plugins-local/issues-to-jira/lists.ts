// What the list reads: the repositories that belong to this person's work, their issues, and what Jira knows of these.

import type { Context, EpochMs } from "@earendil-works/pi-roam/v1";
import { useErrorText } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { useSpaces } from "./hc-window.ts";
import { type HeldDesk, type Reading, useKeptReading, useProjects, useReading } from "./hold.ts";
import type { Known, Listed } from "./issue-rows.ts";
import type { Days, Link } from "./own.ts";

/** The repositories of the spaces of the window and those with pairs, by their names. */
export function useRepositories(held: HeldDesk, pairs: readonly Link[]): Reading<readonly string[]> {
	const folders = [...new Set(useSpaces().flatMap(({ folder }) => folder ?? []))].sort();
	const paired = [...new Set(pairs.map(({ repository }) => repository))];
	const reading = useKeptReading(`folders\n${folders.join("\n")}`, (_fresh, ctx) =>
		Promise.all(folders.map((folder) => held.plain.placeOf({ folder }, ctx))),
	);
	const { last } = reading;
	const found = last?.value.flatMap((place) => (place.kind === "repository" ? place.repository : [])) ?? [];
	const all = [...new Set([...found, ...paired])].sort();
	return { ...reading, last: last === undefined ? undefined : { ...last, value: all } };
}

/** The issues of `repositories`, each for itself: one that can't be read keeps no other back. */
export function useLists(held: HeldDesk, repositories: readonly string[], days: Days): Reading<readonly Listed[]> {
	const errorText = useErrorText();
	return useReading([days, ...repositories].join("\n"), (fresh, ctx) =>
		Promise.all(
			repositories.map((repository) =>
				held.plain.issues({ repository, days, fresh }, ctx).then(
					({ issues, cut, at }) => ({ repository, issues, cut, error: undefined, at }),
					(error: unknown) => ({
						...{ repository, issues: [], cut: false, error: errorText(error) },
						at: Date.now() as EpochMs,
					}),
				),
			),
		),
	);
}

/** How many issues and keys one question to Jira has. */
const AT_ONCE = 100;

const NOTHING: Known = { issues: new Set(), linked: new Map(), tickets: new Map() };

/** The question to Jira of what it has for the issues. */
export type Lookup = Omit<Reading<Known>, "last"> & { readonly known: Known };

/** What Jira knows of the issues in `lists`; nothing while Jira can't be used. The last answer names its own issues. */
export function useKnown(held: HeldDesk, lists: readonly Listed[], pairs: readonly Link[]): Lookup {
	const { jira } = held.data.setup;
	const projects = useProjects(held);
	const ticked = projects.last?.value;
	const { issues, keys } = useMemo(
		() => askedOf(lists, pairs, new Set(ticked?.map(({ key }) => key))),
		[lists, pairs, ticked],
	);
	const site = jira.kind === "ready" && ticked !== undefined && ticked.length > 0 ? jira.site : null;
	const isAsked = site !== null && issues.length + keys.length > 0;
	const asked = isAsked ? [site, ...issues, ...keys].join("\n") : null;
	const { last, ...reading } = useKeptReading(asked, async (_fresh, ctx) => ({
		site,
		known: await knownBy(held, issues, keys, ctx),
	}));
	const known = isAsked && last?.value.site === site ? last.value.known : NOTHING;
	const isNow = last?.of === asked && !reading.pending && reading.error === undefined;
	return {
		// Without the projects nothing is asked, so what kept them back keeps this back too.
		error: projects.error ?? reading.error,
		pending: projects.pending || reading.pending,
		again: () => {
			projects.again();
			reading.again();
		},
		// An old answer still shows, but says of no issue that Jira has no ticket: there can be one since then.
		known: isNow ? known : { ...known, issues: NOTHING.issues },
	};
}

/** The issues without a pair, for their web links, and the keys of the pairs and in the texts of the others. */
function askedOf(lists: readonly Listed[], pairs: readonly Link[], ticked: ReadonlySet<string>) {
	const tickets = new Map(pairs.map(({ issue, ticket }) => [issue, ticket]));
	const all = lists.flatMap((list) => list.issues);
	const free = all.filter(({ url }) => !tickets.has(url));
	// Much in a text only looks like a key, as "UTF-8" does.
	const named = free.flatMap((issue) => issue.keys.filter((key) => ticked.has(key.slice(0, key.lastIndexOf("-")))));
	const paired = all.flatMap(({ url }) => tickets.get(url) ?? []);
	return { issues: free.map(({ url }) => url), keys: [...new Set([...paired, ...named])] };
}

/** What Jira has for `issues`, and what stands under each of `keys`. */
export async function knownBy(
	held: HeldDesk,
	issues: readonly string[],
	keys: readonly string[],
	ctx: Context,
): Promise<Known> {
	const parts = Array.from({ length: Math.ceil(Math.max(issues.length, keys.length) / AT_ONCE) }, (_none, at) => {
		const part = [at * AT_ONCE, (at + 1) * AT_ONCE] as const;
		return held.plain.known({ issues: issues.slice(...part), keys: keys.slice(...part) }, ctx);
	});
	const said = await Promise.all(parts);
	return {
		issues: new Set(issues),
		linked: new Map(said.flatMap(({ linked }) => linked.map(({ issue, ticket }) => [issue, ticket]))),
		tickets: new Map(said.flatMap(({ tickets }) => tickets.map((one) => [one.asked, one]))),
	};
}
