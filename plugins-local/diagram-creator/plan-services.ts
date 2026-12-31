// The template Services: the apps by group, with their host as a chip. Above them the way in, below them the parts that they
// share, each only where the records say so. Pure.

import type { Card, Cluster, Plan } from "./layout.ts";
import { cardOf, hostOf, isHost, type PlanWords, type Sheet, sumOf } from "./plan.ts";
import { clustersOf, inOrder, isGuest, type Thing, type Things } from "./things.ts";

const [WAY_IN, SHARED] = ["services:in", "services:shared"];

/** The groups that the way in can come from. */
const ENTRY_GROUPS = new Set(["Network Infrastructure", "Access and Secrets"]);
/** The products of these groups that let people in: reverse proxies, sign-on and remote access. */
const ENTRY_LOGOS = new Set(["caddy", "nginx", "traefikproxy", "cloudflare", "authentik", "tailscale", "wireguard"]);
const STORE_KINDS = new Set(["Database", "Bucket", "Storage"]);

/** The template at the level Overview or Services; `undefined`: the view has no apps. */
export function apps(things: Things, words: PlanWords, level: "overview" | "services"): Sheet | undefined {
	const { shown, all } = things;
	const carriers = new Set(shown.flatMap(({ runsOn }) => runsOn));
	// A guest that nothing is recorded on is an app of its own.
	const isApp = (thing: Thing) =>
		thing.kind === "App" || thing.kind === "Function" || (isGuest(thing) && !carriers.has(thing.id));
	const used = shown.filter(isApp);
	if (used.length === 0) return undefined;
	const { usersOf, isLinked } = linksBetween(shown, used);
	const isEntry = (thing: Thing) =>
		ENTRY_GROUPS.has(thing.group) &&
		isApp(thing) &&
		(ENTRY_LOGOS.has(thing.logo ?? "") || usersOf(thing).some(({ group }) => !ENTRY_GROUPS.has(group)));
	const wayIn = inOrder(used.filter(isEntry));
	const entries = new Set(wayIn);
	const shared = inOrder(
		shown.filter(
			(thing) =>
				!entries.has(thing) &&
				thing.kind !== "Part" &&
				(STORE_KINDS.has(thing.kind) || thing.group === "Backup" || (isApp(thing) && usersOf(thing).length > 1)),
		),
	);
	const isSet = new Set([...wayIn, ...shared]);
	const groups = clustersOf(used.filter((thing) => !isSet.has(thing)));

	const hostNames = hostNamesOf(all);
	const card = (thing: Thing): Card => {
		const [first, ...more] = hostNames(thing);
		return {
			...cardOf(thing),
			// The chip says where it runs: an address would only fill the card.
			code: "",
			note: thing.model === "" || thing.model === thing.name ? thing.role || thing.address : thing.model,
			chips: first === undefined ? [] : [more.length === 0 ? first : `${first} +${more.length}`],
			go: isHost(thing, shown) ? hostOf(thing) : undefined,
			isLarge: true,
		};
	};
	const isSum = level === "overview";
	const panel = (id: string, title: string, look: string, members: readonly Thing[]): Cluster => ({
		...{ id, title, look, count: members.length, hosts: [], go: undefined },
		...(isSum ? { cards: [], sum: sumOf(members) } : { cards: members.map(card), sum: undefined }),
	});
	const links = [...groups].flatMap(([id, members]): Plan["links"] => {
		const isTo = (targets: readonly Thing[], field: "connectedTo" | "runsOn") =>
			members.some((one) => targets.some((two) => isLinked(one, two, field)));
		return [
			...(isTo(wayIn, "connectedTo")
				? [{ kind: "network", from: WAY_IN, to: id } as const]
				: isTo(wayIn, "runsOn")
					? [{ kind: "runs", side: "above", from: WAY_IN, to: id } as const]
					: []),
			...(isTo(shared, "connectedTo")
				? [{ kind: "network", side: "below", from: SHARED, to: id } as const]
				: isTo(shared, "runsOn")
					? [{ kind: "runs", from: SHARED, to: id } as const]
					: []),
		];
	});
	return {
		title: things.title,
		subtitle: `${words.aboutServices}  ·  ${words.things(used.length + shared.filter((one) => !isApp(one)).length)}`,
		plan: {
			...(isSum ? { cardWidth: 330, cardHeight: 118 } : { cardWidth: 262, cardHeight: 88 }),
			stretch: 0.25,
			above: [
				...(wayIn.length === 0 ? [] : [{ ...panel(WAY_IN, words.wayIn, "Way in", wayIn), isWhole: true as const }]),
				...[...groups].map(([group, members]) => ({
					...panel(group, group, group, members),
					go: { kind: "cluster", id: group } as const,
				})),
			],
			platform:
				shared.length === 0 ? undefined : { ...panel(SHARED, words.shared, "Shared parts", shared), isWhole: true },
			below: [],
			links,
		},
	};
}

/** The links of the tables, read from both ends. */
function linksBetween(shown: readonly Thing[], used: readonly Thing[]) {
	const users = new Map<string, Thing[]>();
	for (const thing of used)
		for (const id of new Set([...thing.connectedTo, ...thing.runsOn])) {
			if (id === thing.id) continue;
			const list = users.get(id);
			if (list === undefined) users.set(id, [thing]);
			else list.push(thing);
		}
	const byId = new Map(shown.map((thing) => [thing.id, thing]));
	return {
		/** The apps that are connected to `thing`, that it is connected to, or that run on it. */
		usersOf: (thing: Thing): readonly Thing[] => [
			...new Set([
				...(users.get(thing.id) ?? []),
				...thing.connectedTo.flatMap((id) => {
					const other = byId.get(id);
					return other !== undefined && other !== thing && used.includes(other) ? [other] : [];
				}),
			]),
		],
		isLinked: (one: Thing, two: Thing, field: "connectedTo" | "runsOn") =>
			one[field].includes(two.id) || two[field].includes(one.id),
	};
}

/** The names of the computers at the bottom of what a thing runs on. */
function hostNamesOf(all: readonly Thing[]): (thing: Thing) => readonly string[] {
	const byId = new Map(all.map((thing) => [thing.id, thing]));
	return (thing) => {
		const seen = new Set([thing]);
		const names: string[] = [];
		for (const one of seen) {
			const on = one.runsOn.flatMap((id) => byId.get(id) ?? []);
			if (on.length === 0 && one !== thing) names.push(one.name);
			for (const next of on) seen.add(next);
		}
		return names;
	};
}
