// The search over all of Travelr. It runs on the server, which has all of the data: a page gets the hits alone.

import type { Found, Hit, Issue, Travelr } from "./travelr-own.ts";

/** The most hits that a page gets. */
const HITS_MAX = 60;

/** What of `data` has each word of `text`, in any case: names first, then the work, then the sessions, newest first. */
export function found(data: Travelr | null, text: string): Found {
	const words = text.toLowerCase().split(/\s+/).filter(Boolean);
	if (data === null || words.length === 0) return { hits: [], total: 0 };
	const hits: Hit[] = [];
	let total = 0;
	for (const { hit, says } of entries(data)) {
		const all = says.join("\n").toLowerCase();
		if (!words.every((word) => all.includes(word))) continue;
		total += 1;
		if (hits.length < HITS_MAX) hits.push(hit);
	}
	return { hits, total };
}

/** One thing that can be found: how it shows, and the texts that a search looks in. */
type Entry = { readonly hit: Hit; readonly says: readonly string[] };

function* entries({ repos, initiatives, proposals, sessions }: Travelr): Generator<Entry> {
	const cards = new Set(repos.map(({ head }) => head.name));
	const atRepo = (id: string) => (cards.has(id) ? ({ kind: "repo", id } as const) : null);
	for (const { head } of repos)
		yield {
			hit: { kind: "repo", title: head.name, of: "", place: { kind: "repo", id: head.name }, href: null },
			says: [head.name, head.next ?? ""],
		};
	for (const { head } of initiatives)
		yield {
			hit: { kind: "initiative", title: head.name, of: "", place: { kind: "initiative", id: head.id }, href: null },
			says: [head.name, head.goal],
		};
	const works = initiatives.flatMap(({ workstreams }) => workstreams);
	for (const { title, purpose, milestone, next, initiative, initiativeName } of works)
		yield {
			hit: {
				kind: "workstream",
				title,
				of: initiativeName,
				place: { kind: "initiative", id: initiative },
				href: null,
			},
			says: [title, purpose, milestone ?? "", next ?? ""],
		};
	// An issue can stand at more than one workstream.
	const told = new Set<string>();
	function* issues(list: readonly Issue[]): Generator<Entry> {
		for (const { repo, number, title, labels, href } of list) {
			const name = `${repo} #${number}`;
			if (told.has(name)) continue;
			told.add(name);
			yield { hit: { kind: "issue", title, of: name, place: atRepo(repo), href }, says: [name, title, ...labels] };
		}
	}
	for (const work of works) yield* issues(work.issues);
	for (const { unsortedIssues } of repos) yield* issues(unsortedIssues);
	for (const { title, repo, number, draft, reason, href } of proposals) {
		const of = `${repo} #${number}`;
		yield {
			hit: { kind: "update", title, of, place: { kind: "updates", id: "" }, href },
			says: [of, title, draft, reason],
		};
	}
	for (const { repo, host, outcome, source } of sessions)
		yield {
			hit: { kind: "session", title: outcome, of: repo, place: atRepo(repo), href: source?.href ?? null },
			says: [repo, host, outcome, source?.label ?? ""],
		};
}
