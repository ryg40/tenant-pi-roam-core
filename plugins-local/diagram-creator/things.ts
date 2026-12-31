// What a diagram is made of: the things of the tables, their clusters, and the same things with neutral names. Pure.

import { LOGOS } from "./logos.ts";

/** One record of the tables, as texts. An unknown text is `""`. */
export type Thing = {
	readonly id: string;
	readonly name: string;
	readonly kind: string;
	readonly group: string;
	/** The ids of the things that this one runs on, and of those that it hangs on. */
	readonly runsOn: readonly string[];
	readonly connectedTo: readonly string[];
	readonly address: string;
	readonly network: string;
	/** The port of the switch, or the one that an app is published on. */
	readonly port: string;
	readonly model: string;
	readonly system: string;
	readonly cpu: string;
	readonly memory: string;
	readonly storage: string;
	readonly role: string;
	/** The logo by its name in `logos.ts`; `undefined`: none. */
	readonly logo: string | undefined;
	/** Whether this part is a graphics card or another device for computing. */
	readonly isAccelerator: boolean;
};

/** The things that a diagram shows, and all things, so that a link to one outside of the view has its name. */
export type Things = { readonly title: string; readonly shown: readonly Thing[]; readonly all: readonly Thing[] };

/** The cluster of the hosts: the foundation of the diagram. */
export const PLATFORM = "Compute Platform";

/** The groups of the table in the order of the diagram. Those after the platform stand below it. */
export const GROUPS = [
	"Network Infrastructure",
	"Security Cameras",
	"Access and Secrets",
	"Web Sites",
	"AI and LLM",
	"Agentic Development",
	"Media and Personal Storage",
	"Backup",
	PLATFORM,
	"Smart Home",
	"Consumer Devices",
	"Other",
] as const;

/** The kinds in the order inside a cluster. */
export const KINDS = [
	"Gateway",
	"Switch",
	"Access point",
	"Camera",
	"Server",
	"Storage",
	"Instance",
	"Virtual machine",
	"Container",
	"App",
	"Function",
	"Database",
	"Bucket",
	"Volume",
	"Network",
	"Address",
	"Load balancer",
	"DNS zone",
	"Certificate",
	"Identity",
	"Key",
	"Budget",
	"Part",
	"TV",
	"Streaming box",
	"Phone",
	"Tablet",
	"Watch",
	"Laptop",
	"Desktop",
	"Speaker",
	"Printer",
	"Game console",
	"Smart home hub",
	"Smart home device",
	"Appliance",
	"Other",
] as const;

/** The kinds that hold others: a host has its own page in the level Detail. */
const GUESTS = new Set(["Virtual machine", "Container", "Instance"]);

/** Whether `thing` is a guest of a host. */
export const isGuest = (thing: Thing) => GUESTS.has(thing.kind);

const place = (list: readonly string[], one: string) => {
	const at = list.indexOf(one);
	return at < 0 ? list.length : at;
};

/** Numbers inside a name count as numbers: `node-2` comes before `node-10`. */
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The things in the order inside a cluster: by kind, then by name. */
export function inOrder(things: readonly Thing[]): readonly Thing[] {
	return [...things].sort((a, b) => place(KINDS, a.kind) - place(KINDS, b.kind) || collator.compare(a.name, b.name));
}

/** The things of each group, in the order of the diagram. A group of the owner's own stands before the platform. */
export function clustersOf(things: readonly Thing[]): ReadonlyMap<string, readonly Thing[]> {
	const clusters = new Map<string, Thing[]>();
	for (const thing of things) {
		const cluster = clusters.get(thing.group);
		if (cluster === undefined) clusters.set(thing.group, [thing]);
		else cluster.push(thing);
	}
	const before = place(GROUPS, PLATFORM) - 0.5;
	const rank = (name: string) => ((GROUPS as readonly string[]).includes(name) ? place(GROUPS, name) : before);
	return new Map(
		[...clusters]
			.sort(([a], [b]) => rank(a) - rank(b) || collator.compare(a, b))
			.map(([name, members]) => [name, inOrder(members)]),
	);
}

/** The things that run on `id`, directly. */
export const runningOn = (things: readonly Thing[], id: string) =>
	inOrder(things.filter((thing) => thing.runsOn.includes(id)));

/** The words by which a record can mean a logo that has another name. */
const ALIASES: ReadonlyMap<string, string> = new Map([
	["unifi", "ubiquiti"],
	["hue", "philipshue"],
	["geforce", "nvidia"],
	["hashicorpvault", "vault"],
	["traefik", "traefikproxy"],
	["postgres", "postgresql"],
	["paperless", "paperlessngx"],
	["pve", "proxmox"],
	["nodejs", "nodedotjs"],
	["alpine", "alpinelinux"],
	["hewlettpackard", "hp"],
	["webos", "lg"],
	["ryzen", "amd"],
]);

/** The logo that the first words of `text` name; `undefined`: none. The answer is always a name of the own list. */
export function logoNamed(text: string): string | undefined {
	const words = text
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((word) => word !== "")
		.slice(0, 3);
	for (let count = words.length; count > 0; count--) {
		const name = words.slice(0, count).join("");
		const logo = ALIASES.get(name) ?? name;
		if (LOGOS.has(logo)) return logo;
	}
	return undefined;
}

const ACCELERATOR =
	/\b(?:gpu|tpu|npu|geforce|rtx|gtx|quadro|tesla|radeon|instinct|coral|hailo|accelerator)\b|\barc [ab]\d/i;

/** Whether a record of this kind with this name and model is an accelerator. */
export const isAcceleratorNamed = (kind: string, text: string) => kind === "Part" && ACCELERATOR.test(text);

/** An amount of memory or storage, such as "64 GB" or "2 x 2 TB", that is no piece of a longer word or number. */
const AMOUNT = /(?<![\w.,:-])(?:\d{1,3} ?[x×] ?)?\d{1,5}(?:[.,]\d{1,3})? ?[KMGTP]i?B\b/gi;

/**
 * The same things for a drawing that people outside may see. No text that a person typed gets through: each value comes
 * from the lists of this plugin (kinds, groups, titles of logos), is an amount with its unit, is a word with a number (a
 * network, a group of the owner's own), or is empty.
 */
export function withoutNames(
	{ shown, all }: Things,
	words: { readonly title: string; readonly thing: string; readonly group: string; readonly network: string },
): Things {
	const kindOf = (thing: Thing) => ((KINDS as readonly string[]).includes(thing.kind) ? thing.kind : words.thing);
	const productOf = (logo: string | undefined) => LOGOS.get(logo ?? "")?.title;
	const amountsIn = (text: string) => (text.match(AMOUNT) ?? []).join(", ");
	const titleOf = (thing: Thing) => (PRODUCTS.has(thing.kind) ? productOf(thing.logo) : undefined) ?? kindOf(thing);
	const [groups, networks] = [new Map<string, string>(), new Map<string, string>()];
	const numbered = (names: Map<string, string>, word: string, name: string) => {
		const known = names.get(name) ?? `${word} ${names.size + 1}`;
		names.set(name, known);
		return known;
	};
	const groupOf = (group: string) =>
		(GROUPS as readonly string[]).includes(group) ? group : numbered(groups, words.group, group);
	const titles = inOrder(all).map((thing) => ({ thing, title: titleOf(thing) }));
	const count = new Map<string, number>();
	for (const { title } of titles) count.set(title, (count.get(title) ?? 0) + 1);
	const used = new Map<string, number>();
	const changed = new Map<string, Thing>();
	for (const { thing, title } of titles) {
		const number = (used.get(title) ?? 0) + 1;
		used.set(title, number);
		changed.set(thing.id, {
			id: thing.id,
			name: count.get(title) === 1 ? title : `${title} ${number}`,
			kind: kindOf(thing),
			group: groupOf(thing.group),
			runsOn: thing.runsOn,
			connectedTo: thing.connectedTo,
			address: "",
			network: thing.network === "" ? "" : numbered(networks, words.network, thing.network),
			port: "",
			model: "",
			system: "",
			cpu: productOf(logoNamed(thing.cpu)) ?? "",
			memory: amountsIn(thing.memory),
			storage: amountsIn(thing.storage),
			role: "",
			logo: thing.logo,
			isAccelerator: thing.isAccelerator,
		});
	}
	return {
		title: words.title,
		shown: shown.map(({ id }) => changed.get(id)!),
		all: all.map(({ id }) => changed.get(id)!),
	};
}

/** The kinds that are products: with hidden names they have the title of their logo. */
const PRODUCTS = new Set(["App", "Container", "Virtual machine", "Part"]);
