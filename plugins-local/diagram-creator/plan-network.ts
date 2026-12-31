// The template Network: the path from the internet over the gateways, switches and access points to what hangs on them.
// Only recorded links count. What has none stands in its network, or in a panel that says so. Pure.

import { DEVICES } from "./devices.ts";
import type { Card, Cluster, Sum, Tie } from "./layout.ts";
import { cardOf, hostOf, isHost, type PlanWords, type Sheet, sumOf } from "./plan.ts";
import { clustersOf, inOrder, type Thing, type Things } from "./things.ts";

const [INTERNET, GATEWAYS, GEAR] = ["path:internet", "path:gateways", "path:gear"];

const isGateway = ({ kind }: Thing) => kind === "Gateway";
const isGear = ({ kind }: Thing) => kind === "Switch" || kind === "Access point";
const isOnPath = (thing: Thing) => isGateway(thing) || isGear(thing);

/** Whether another thing can hang on this one: a device, not an app or a part. */
const isDevice = ({ kind }: Thing) => DEVICES.has(kind) && kind !== "Part";

/** The most names of devices on one card. */
const NAMES_MAX = 3;

/** The template at the level Overview or Services; `undefined`: the view has no records. */
export function network(things: Things, words: PlanWords, level: "overview" | "services"): Sheet | undefined {
	const { shown } = things;
	if (shown.length === 0) return undefined;
	const { uplinks, folded, carried } = linksOf(things);
	const stands = shown.filter((thing) => !folded.has(thing.id));
	const gateways = inOrder(stands.filter(isGateway));
	const gear = inOrder(stands.filter(isGear));
	const others = stands.filter((thing) => !isOnPath(thing));
	const linked = clustersOf(others.filter((thing) => uplinks(thing).length > 0));
	const alone = others.filter((thing) => uplinks(thing).length === 0);

	// The number of devices on the path: with a single one, no card needs to name it.
	const path = new Set([...gateways, ...gear]);
	const isPlain = path.size < 2;
	const card = (thing: Thing): Card => {
		const on = uplinks(thing).filter((up) => !isPlain || !path.has(up));
		// The line to a switch comes from the only gateway: its name would say nothing new.
		const names = isGear(thing) && gateways.length === 1 ? on.filter((up) => up !== gateways[0]) : on;
		const port = /^\d+$/.test(thing.port) ? `${words.port} ${thing.port}` : thing.port;
		const named = names.slice(0, NAMES_MAX).map(({ name }) => name);
		const more = names.length > NAMES_MAX ? ` +${names.length - NAMES_MAX}` : "";
		const where = [`${named.join(", ")}${more}`, port].filter((text) => text !== "");
		const here = carried.get(thing.id)?.length ?? 0;
		return {
			...cardOf(thing),
			id: thing.id,
			chips: [...(here === 0 ? [] : [words.runHere(here)]), ...(where.length === 0 ? [] : [where.join("  ·  ")])],
			go: isHost(thing, shown) ? hostOf(thing) : undefined,
		};
	};
	const isSum = level === "overview";
	const panel = (id: string, title: string, look: string, members: readonly Thing[]): Cluster => ({
		...{ id, title, look, count: members.length, hosts: [], go: undefined },
		...(isSum ? { cards: [], sum: sumWith(members) } : { cards: members.map(card), sum: undefined }),
	});
	/** The sum of a panel, with the number of the things that have no card because they run on one of `members`. */
	const sumWith = (members: readonly Thing[]): Sum => {
		const { note, cards } = sumOf(members);
		const here = new Set(members.flatMap(({ id }) => carried.get(id) ?? [])).size;
		return { note: here === 0 ? note : `${note}  ·  ${words.runHere(here)}`, cards };
	};

	const above = [...linked].map(([group, members]) => ({
		...panel(group, group, group, members),
		go: { kind: "cluster", id: group } as const,
	}));
	const named = Map.groupBy(alone, (thing) => thing.network);
	const below = [...named.keys()]
		.filter((name) => name !== "")
		.sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
		.map((name) => {
			// A network can have the name of a group. The word says which of the two this is.
			const title = name.toLowerCase().includes(words.network.toLowerCase()) ? name : `${words.network}: ${name}`;
			return panel(`network:${name}`, title, "Named network", inOrder(named.get(name)!));
		});
	const none = named.get("") ?? [];
	if (none.length > 0) below.push(panel("path:none", words.noConnection, "Other", inOrder(none)));

	const ties = tiesOf([...gateways, ...gear, ...[...linked.values()].flat()], uplinks);
	const panelOf = new Map<string, string>([
		[INTERNET, INTERNET],
		...gateways.map(({ id }) => [id, GATEWAYS] as const),
		...gear.map(({ id }) => [id, GEAR] as const),
		...[...linked].flatMap(([group, members]) => members.map(({ id }) => [id, group] as const)),
	]);
	const lines = Map.groupBy(ties, ({ from, to }) => `${panelOf.get(from)}\n${panelOf.get(to)}`);
	const cards = above.flatMap((cluster) => cluster.cards);
	return {
		title: things.title,
		subtitle: `${words.aboutNetwork}  ·  ${words.things(shown.length)}`,
		plan: {
			...(isSum
				? { cardWidth: 330, cardHeight: 118 }
				: {
						cardWidth: 300,
						cardHeight: [...cards, ...gear.map(card), ...alone.map(card)].some(({ chips }) => chips.length > 0)
							? 88
							: 62,
					}),
			stretch: 0.25,
			above,
			platform: undefined,
			below,
			links: [...lines.values()].flatMap((same) => {
				const [from, to] = [panelOf.get(same[0]!.from)!, panelOf.get(same[0]!.to)!];
				return from === to ? [] : [{ kind: "network", from, to, ties: same } as const];
			}),
			path: {
				internet: ties.some(({ from }) => from === INTERNET)
					? bare(INTERNET, [
							{
								...{
									title: words.internet,
									note: "",
									code: "",
									logo: undefined,
									kind: "Internet",
									id: INTERNET,
								},
								...{ chips: [], facts: [], go: undefined, isLarge: true as const },
							},
						])
					: undefined,
				gateways:
					gateways.length === 0
						? undefined
						: { ...bare(GATEWAYS, []), count: gateways.length, hosts: gateways.map(card) },
				gear: gear.length === 0 ? undefined : panel(GEAR, words.gear, "Network Infrastructure", gear),
				singles: isSum ? [] : ties,
			},
		},
	};
}

const bare = (id: string, cards: readonly Card[]): Cluster => ({
	...{ id, title: "", look: "Network Infrastructure", count: cards.length, cards, hosts: [] },
	...{ sum: undefined, go: undefined, isBare: true },
});

const rankOf = (thing: Thing) => (isGateway(thing) ? 0 : isGear(thing) ? 1 : 2);

/**
 * What each thing hangs on, and the things that are only counted on another card: those without a link and a network that
 * run on a thing of the view. They are on the network through it.
 */
function linksOf({ shown, all }: Things) {
	const everything = new Map(all.map((thing) => [thing.id, thing]));
	const known = new Map(shown.map((thing) => [thing.id, thing]));
	const found = new Map(shown.map((thing) => [thing.id, new Set<Thing>()]));
	/** Links that lead to no device, such as that of an app to its database, and the other ends of links. */
	const other = new Map(shown.map((thing) => [thing.id, new Set<Thing>()]));
	// Also the records outside the view: a switch there can be the only one that has the link.
	for (const thing of all)
		for (const id of thing.connectedTo) {
			const target = everything.get(id);
			if (target === undefined || target === thing) continue;
			// Some tables have the link on the switch, not on the device: it is the same link.
			if (known.has(id) && rankOf(target) > rankOf(thing)) found.get(id)!.add(thing);
			else if (isDevice(target)) found.get(thing.id)?.add(target);
			else other.get(thing.id)?.add(target);
			other.get(id)?.add(thing);
		}
	const uplinks = ({ id }: Thing): readonly Thing[] => [...found.get(id)!];
	const hostsOf = (thing: Thing) => thing.runsOn.flatMap((id) => (id === thing.id ? [] : (known.get(id) ?? [])));
	const isLoose = (thing: Thing) =>
		!isOnPath(thing) && uplinks(thing).length === 0 && thing.network === "" && hostsOf(thing).length > 0;
	const folded = new Set<string>();
	const carried = new Map<string, Thing[]>();
	for (const thing of shown) {
		if (!isLoose(thing)) continue;
		// The set grows while the loop goes through it, up to the first things that have a card.
		const seen = new Set([thing]);
		const carriers: Thing[] = [];
		for (const one of seen)
			if (one === thing || isLoose(one)) for (const host of hostsOf(one)) seen.add(host);
			else carriers.push(one);
		// Things that only run on each other have no such host: they keep their cards.
		if (carriers.length === 0) continue;
		folded.add(thing.id);
		for (const { id } of carriers) carried.set(id, [...(carried.get(id) ?? []), thing]);
	}
	// What would stand in "No connection recorded" and has a connection after all: its card names the other end.
	for (const thing of shown)
		if (!isOnPath(thing) && uplinks(thing).length === 0 && thing.network === "" && !folded.has(thing.id))
			found.set(thing.id, other.get(thing.id)!);
	return { uplinks, folded, carried };
}

/** The single links along the path, each one time and from the side of the internet. */
function tiesOf(things: readonly Thing[], uplinks: (thing: Thing) => readonly Thing[]): readonly Tie[] {
	const ids = new Set(things.map(({ id }) => id));
	const ties = new Map<string, Tie>();
	for (const thing of things) {
		const ups = uplinks(thing);
		if (isGateway(thing) && !ups.some(isGateway))
			ties.set(`${INTERNET}\n${thing.id}`, { from: INTERNET, to: thing.id });
		for (const up of ups)
			if (ids.has(up.id) && isOnPath(up) && rankOf(up) < rankOf(thing))
				ties.set(`${up.id}\n${thing.id}`, { from: up.id, to: thing.id });
	}
	return [...ties.values()];
}
