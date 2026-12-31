// What each level of detail shows: from things to clusters with cards, before they have their places. Pure.

import { DEVICES } from "./devices.ts";
import type { Card, Cluster, Plan, Subject, Sum } from "./layout.ts";
import { clustersOf, isGuest, PLATFORM, runningOn, type Thing, type Things } from "./things.ts";

/** The levels of detail, from the whole to one part. */
export const LEVELS = ["overview", "services", "detail"] as const;

/** A level of detail. */
export type Level = (typeof LEVELS)[number];

/** The words of a drawing in the language of the person. */
export type PlanWords = {
	readonly runsOn: string;
	readonly connectedTo: string;
	readonly holds: string;
	readonly address: string;
	readonly network: string;
	readonly system: string;
	readonly hardware: string;
	readonly role: string;
	readonly port: string;
	readonly internet: string;
	readonly gear: string;
	readonly noConnection: string;
	readonly noHost: string;
	readonly guests: string;
	readonly accelerators: string;
	readonly processor: string;
	readonly memory: string;
	readonly storage: string;
	readonly band: string;
	readonly wayIn: string;
	readonly shared: string;
	readonly aboutNetwork: string;
	readonly aboutCompute: string;
	readonly aboutServices: string;
	readonly runHere: (count: number) => string;
	readonly things: (count: number) => string;
	readonly groups: (count: number) => string;
};

/** A diagram without places, with the words of its head. */
export type Sheet = {
	readonly title: string;
	readonly subtitle: string;
	readonly plan: Plan;
};

/** The clusters and the hosts that the level Detail can show. */
export function subjectsOf({ shown }: Things): readonly { readonly subject: Subject; readonly name: string }[] {
	const clusters = [...clustersOf(shown).keys()].map((id) => ({
		subject: { kind: "cluster", id } as const,
		name: id,
	}));
	const hosts = shown.filter((thing) => isHost(thing, shown));
	return [...clusters, ...hosts.map(({ id, name }) => ({ subject: { kind: "host", id } as const, name }))];
}

/** A host is what other things run on. */
export const isHost = ({ id }: Thing, shown: readonly Thing[]) => shown.some(({ runsOn }) => runsOn.includes(id));

/** The level Overview: each cluster with its number and its main logos. */
export function overview(things: Things, words: PlanWords): Sheet {
	return mapOf(things, words, { cardWidth: 330, cardHeight: 118, stretch: 0.3 }, (id, members) => {
		const go = { kind: "cluster", id } as const;
		const frame = { id, title: id, look: id, count: members.length, cards: [], go };
		// The hosts carry the others: as long as they are few, each one is there by name.
		const hosts = members.filter(isBig);
		if (hosts.length > 0 && hosts.length <= HOSTS_MAX)
			return { ...frame, sum: undefined, hosts: hosts.map((host) => hostCard(host, things.shown)) };
		return { ...frame, hosts: [], sum: sumOf(members) };
	});
}

/** The kinds of `members` with their numbers, and one card for each different logo. */
export function sumOf(members: readonly Thing[]): Sum {
	const kinds = new Map<string, number>();
	for (const { kind } of members) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
	const note = [...kinds]
		.sort(([, a], [, b]) => b - a)
		.map(([kind, count]) => `${count} × ${kind}`)
		.join("  ·  ");
	const seen = new Set<string>();
	const main = members.filter(({ logo, kind, name }) => {
		const key = logo ?? (DEVICES.has(kind) ? kind : name.slice(0, 1).toUpperCase());
		return !seen.has(key) && seen.add(key);
	});
	const cards = [...main.filter(({ logo }) => logo !== undefined), ...main.filter(({ logo }) => logo === undefined)];
	return { note, cards: cards.map((thing) => cardOf(thing)) };
}

/** The level Services: a card for each thing. */
export function services(things: Things, words: PlanWords): Sheet {
	return mapOf(things, words, { cardWidth: 242, cardHeight: 62, stretch: 0.3 }, (id, members) => {
		const card = (thing: Thing) => ({
			...cardOf(thing),
			go: isHost(thing, things.shown) ? hostOf(thing) : undefined,
		});
		return {
			...{ id, title: id, look: id, count: members.length, sum: undefined, go: { kind: "cluster", id } },
			hosts: members.filter(isBig).map((thing) => hostCard(thing, things.shown)),
			cards: members.filter((thing) => !isBig(thing)).map(card),
		};
	});
}

/** The most hosts that the level Overview shows by name. */
const HOSTS_MAX = 6;

/** Whether `thing` has a wide card in the band of the platform. */
const isBig = ({ group, kind }: Thing) => group === PLATFORM && kind === "Server";

const hostCard = (thing: Thing, shown: readonly Thing[]): Card => ({
	...cardOf(thing),
	chips: chipsOf(thing),
	go: isHost(thing, shown) ? hostOf(thing) : undefined,
});

/** The place of a host in the level Detail. */
export const hostOf = ({ id }: Thing): Subject => ({ kind: "host", id });

/** All clusters in their order, with the lines that the links of the things give. */
function mapOf(
	{ title, shown }: Things,
	words: PlanWords,
	size: Pick<Plan, "cardWidth" | "cardHeight" | "stretch">,
	clusterOf: (id: string, members: readonly Thing[]) => Cluster,
): Sheet {
	const groups = clustersOf(shown);
	const byId = new Map(shown.map((thing) => [thing.id, thing]));
	const hub = hubOf(groups, byId);
	const ids = [...groups.keys()].sort((a, b) => Number(b === hub) - Number(a === hub));
	const at = ids.indexOf(PLATFORM);
	const middle = at < 0 ? ids.length : at;
	const cluster = (id: string) => clusterOf(id, groups.get(id)!);
	const others = (from: string) => ids.filter((id) => id !== from);
	const links = [
		...(hub === undefined
			? []
			: others(hub)
					.filter((id) => reaches(groups.get(id)!, hub, "connectedTo", byId))
					.map((to) => ({ kind: "network", from: hub, to }) as const)),
		...others(PLATFORM)
			.filter((id) => reaches(groups.get(id)!, PLATFORM, "runsOn", byId))
			.map((to) => ({ kind: "runs", from: PLATFORM, to }) as const),
	];
	return {
		title,
		subtitle: `${words.things(shown.length)}  ·  ${words.groups(groups.size)}`,
		plan: {
			...size,
			links,
			above: ids.slice(0, middle).map(cluster),
			platform: at < 0 ? undefined : cluster(PLATFORM),
			below: ids.slice(middle + 1).map(cluster),
		},
	};
}

/** The cluster that most things of other clusters are connected to: the network. */
function hubOf(groups: ReadonlyMap<string, readonly Thing[]>, byId: ReadonlyMap<string, Thing>): string | undefined {
	const count = new Map<string, number>();
	for (const [id, members] of groups)
		for (const thing of members)
			for (const target of thing.connectedTo) {
				const group = byId.get(target)?.group;
				if (group !== undefined && group !== id && group !== PLATFORM)
					count.set(group, (count.get(group) ?? 0) + 1);
			}
	return [...count].sort(([, a], [, b]) => b - a)[0]?.[0];
}

/** Whether a way over the links of the field leads from one of `things` into `group`. It visits each thing one time. */
function reaches(
	things: readonly Thing[],
	group: string,
	field: "runsOn" | "connectedTo",
	byId: ReadonlyMap<string, Thing>,
): boolean {
	const seen = new Set(things);
	// The set grows while the loop goes through it.
	for (const thing of seen)
		for (const id of thing[field]) {
			const next = byId.get(id);
			if (next?.group === group) return true;
			if (next !== undefined) seen.add(next);
		}
	return false;
}

/** The level Detail of one cluster or one host; `undefined`: it is not in this view. */
export function detail(things: Things, { kind, id }: Subject, words: PlanWords): Sheet | undefined {
	const { shown } = things;
	const { rich, richOn, height } = richCards(things, words);
	const size = { cardWidth: 290, stretch: 0, links: [] };
	if (kind === "cluster") {
		const members = clustersOf(shown).get(id);
		if (members === undefined) return undefined;
		return {
			title: id,
			subtitle: `${things.title}  ·  ${words.things(members.length)}`,
			plan: {
				...size,
				cardHeight: height(members),
				above: byKind(members, id, rich),
				platform: undefined,
				below: [],
			},
		};
	}
	const host = shown.find((thing) => thing.id === id);
	if (host === undefined) return undefined;
	const direct = runningOn(shown, id);
	const inGuests = direct.filter(isGuest).flatMap((guest) => runningOn(shown, guest.id));
	const members = [...new Set([...direct, ...inGuests])].filter((thing) => thing !== host);
	const card = { ...cardOf(host), chips: chipsOf(host) };
	return {
		title: host.name,
		subtitle: `${things.title}  ·  ${words.holds}: ${words.things(members.length)}`,
		plan: {
			...{ ...size, cardHeight: height(members, id), above: [] },
			platform: {
				...{ id: "host", title: host.kind, look: host.group, count: 1, sum: undefined, go: undefined },
				...{ hosts: [card], cards: [] },
			},
			below: byKind(members, undefined, richOn(id)),
		},
	};
}

/** A cluster for each kind, in the order of the kinds. `look`: the colour of all; else that of each kind. */
function byKind(things: readonly Thing[], look: string | undefined, card: (thing: Thing) => Card): readonly Cluster[] {
	const kinds = Map.groupBy(things, ({ kind }) => kind);
	return [...kinds].map(([kind, members]) => ({
		...{ id: kind, title: kind, look: look ?? kind, count: members.length, hosts: [], sum: undefined, go: undefined },
		cards: members.map(card),
	}));
}

/** The most facts on one card. */
const FACTS_MAX = 5;

/** The cards with facts, and the height that all of them need. */
function richCards({ shown, all }: Things, words: PlanWords) {
	const names = new Map(all.map(({ id, name }) => [id, name]));
	const list = (ids: readonly string[]) => ids.flatMap((id) => names.get(id) ?? []).join(", ");
	/** `host`: the one that the diagram is about, so a card need not name it. */
	const factsOf = (thing: Thing, host?: string) =>
		(
			[
				[words.address, thing.address],
				[words.runsOn, list(thing.runsOn.filter((id) => id !== host))],
				[words.connectedTo, list(thing.connectedTo)],
				[
					words.holds,
					runningOn(shown, thing.id)
						.map(({ name }) => name)
						.join(", "),
				],
				[words.hardware, chipsOf(thing).join(", ")],
				[words.system, thing.system],
				[words.network, thing.network],
				[words.role, thing.role],
			] as const
		)
			.filter(([, value]) => value !== "")
			.slice(0, FACTS_MAX);
	const richOn =
		(host?: string) =>
		(thing: Thing): Card => ({
			...cardOf(thing),
			note: thing.model || kindNote(thing),
			code: "",
			facts: factsOf(thing, host),
			go: isHost(thing, shown) ? hostOf(thing) : undefined,
		});
	return {
		richOn,
		rich: richOn(),
		height: (members: readonly Thing[], host?: string) => {
			const most = Math.max(0, ...members.map((thing) => factsOf(thing, host).length));
			return 62 + (most === 0 ? 0 : most * 20 + 12);
		},
	};
}

const chipsOf = ({ cpu, memory, storage }: Thing) => [cpu, memory, storage].filter((chip) => chip !== "");

/** The kind as the second line, when the name does not say it. */
const kindNote = ({ name, kind }: Pick<Thing, "name" | "kind">) => (name.startsWith(kind) ? "" : kind);

/** The card of a thing: its name, and its model or kind with its address. */
export function cardOf({ name, model, kind, address, logo }: Thing): Card {
	return {
		...{ title: name, logo, kind, chips: [], facts: [], go: undefined },
		note: model === name || model === "" ? (address === "" ? kindNote({ name, kind }) : "") : model,
		code: address,
	};
}
