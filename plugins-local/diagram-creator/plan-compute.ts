// The template Compute: a tall panel for each host with what runs on it, its accelerators and its hardware, and the storage
// that stands beside the hosts. It has no figures of use: the tables have none. Pure.

import type { Card, Cluster, Layer } from "./layout.ts";
import { cardOf, hostOf, isHost, type PlanWords, type Sheet, sumOf } from "./plan.ts";
import { inOrder, type Thing, type Things } from "./things.ts";

const BAND = "compute:band";

/** The kinds that are never the computer itself, also when their host is not in the tables. */
const INSIDE = new Set(["Part", "Virtual machine", "Container", "App"]);
const isMachine = ({ kind }: Thing) => kind === "Virtual machine" || kind === "Container";

/** The template at the level Overview or Services; `undefined`: the view has no host and no guest. */
export function compute(things: Things, words: PlanWords, level: "overview" | "services"): Sheet | undefined {
	const { shown } = things;
	const { hosts, band, homeless, placed, within, runsOn } = hostsOf(shown);
	if (hosts.length + band.length + homeless.length === 0) return undefined;
	const card = (thing: Thing): Card => {
		// The parts of a guest stand with its host. Without a host, they are only counted here.
		const here = within(thing).filter(({ kind }) => kind !== "Part" || !placed.has(thing)).length;
		return {
			...cardOf(thing),
			// The card is small: beside an address there is only room for the number.
			...(here > 0
				? { note: words.runHere(here), isNoteFirst: true as const }
				: thing.address === ""
					? {}
					: { note: "" }),
			go: isHost(thing, shown) ? hostOf(thing) : undefined,
		};
	};
	/** Storage has room for its model too. */
	const besideCard = (thing: Thing): Card => {
		const parts = within(thing).length;
		const { note, ...plain } = cardOf(thing);
		return {
			...plain,
			note: [note, ...(parts === 0 ? [] : [words.runHere(parts)])].filter((text) => text !== "").join("  ·  "),
			go: isHost(thing, shown) ? hostOf(thing) : undefined,
		};
	};
	const isSum = level === "overview";
	const stackOf = (host: Thing): Cluster => {
		const inside = within(host);
		const guests = inside.filter(({ kind }) => kind !== "Part");
		const direct = new Set(runsOn(host));
		const parts = inside.filter(({ kind }) => kind === "Part");
		const specs = [
			[words.processor, host.cpu],
			[words.memory, host.memory],
			[words.storage, host.storage],
		] as const;
		const layers: readonly Layer[] = [
			...(isSum
				? []
				: [
						{
							...{ title: words.guests, specs: [], fills: false },
							cards: guests.filter((thing) => direct.has(thing)).map(card),
						},
					]),
			{
				...{ title: words.accelerators, specs: [], fills: true },
				cards: parts.filter(({ isAccelerator }) => isAccelerator).map(cardOf),
			},
			{
				...{ title: words.hardware, specs: specs.filter(([, value]) => value !== ""), fills: true },
				cards: parts.filter(({ isAccelerator }) => !isAccelerator).map(cardOf),
			},
		];
		return {
			...{ id: `host:${host.id}`, title: host.name, look: "Host", count: guests.length, hosts: [] },
			cards: layers.flatMap(({ cards }) => cards),
			sum: isSum ? sumOf(guests) : undefined,
			go: isHost(host, shown) ? hostOf(host) : undefined,
			stack: { head: cardOf(host), layers },
		};
	};
	const panel = (id: string, title: string, look: string, members: readonly Thing[]): Cluster => ({
		...{ id, title, look, count: members.length, hosts: [], go: undefined },
		...{ cards: members.map(id === BAND ? besideCard : card), sum: undefined },
	});
	const stacks = hosts.map(stackOf);
	const drawn = [...hosts, ...band, ...homeless];
	const count = new Set(drawn.flatMap((thing) => [thing, ...within(thing)])).size;
	const isTo = (one: Thing) =>
		band.some(({ id, connectedTo }) => one.connectedTo.includes(id) || connectedTo.includes(one.id));
	/** A line to a host stands for its own links and those of what is on it. */
	const isTied = (host: Thing) => [host, ...within(host)].some(isTo);
	return {
		title: things.title,
		subtitle: `${words.aboutCompute}  ·  ${words.things(count)}`,
		plan: {
			...{ cardWidth: 246, cardHeight: 62 },
			...{ stretch: 0.25, above: stacks, isStacks: true },
			platform: band.length === 0 ? undefined : { ...panel(BAND, words.band, "Backup", band), isWhole: true },
			below: homeless.length === 0 ? [] : [panel("compute:none", words.noHost, "Other", homeless)],
			links: hosts
				.filter(isTied)
				.map(({ id }) => ({ kind: "network", side: "below", from: BAND, to: `host:${id}` }) as const),
		},
	};
}

/** The hosts, the storage beside them, the guests without a host, and what each thing carries. */
function hostsOf(shown: readonly Thing[]) {
	const children = new Map<string, Thing[]>();
	for (const thing of shown)
		for (const id of new Set(thing.runsOn)) {
			if (id === thing.id) continue;
			const list = children.get(id);
			if (list === undefined) children.set(id, [thing]);
			else list.push(thing);
		}
	const ids = new Set(shown.map(({ id }) => id));
	const known = new Map<string, readonly Thing[]>();
	/** All that runs on `host` or is in it, also through a guest. */
	const within = (host: Thing): readonly Thing[] => {
		const before = known.get(host.id);
		if (before !== undefined) return before;
		const seen = new Set([host]);
		for (const one of seen) for (const child of children.get(one.id) ?? []) seen.add(child);
		seen.delete(host);
		const found = inOrder([...seen]);
		known.set(host.id, found);
		return found;
	};
	/** What runs on `host` directly, without its parts. */
	const runsOn = ({ id }: Thing) => (children.get(id) ?? []).filter(({ kind }) => kind !== "Part");
	const isAtBottom = ({ id, runsOn: on }: Thing) => !on.some((one) => one !== id && ids.has(one));
	const roots = shown.filter((thing) => isAtBottom(thing) && !INSIDE.has(thing.kind));
	const isBeside = (thing: Thing) =>
		(thing.kind === "Storage" || thing.group === "Backup") && runsOn(thing).length === 0;
	const isComputer = (thing: Thing) => thing.kind === "Server" || thing.kind === "Instance" || children.has(thing.id);
	const hosts = inOrder(roots.filter((thing) => !isBeside(thing) && isComputer(thing)));
	const placed = new Set(hosts.flatMap(within));
	return {
		hosts,
		band: inOrder(roots.filter(isBeside)),
		homeless: inOrder(shown.filter((thing) => isMachine(thing) && !placed.has(thing))),
		placed,
		within,
		runsOn,
	};
}
