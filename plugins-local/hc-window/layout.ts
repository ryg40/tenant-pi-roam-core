// The spaces, tabs and splits, from the two places where Herdr keeps them: the document `herdr-app` of each machine's
// core (order, names, splits) and the labels of the terminals, which place a terminal that no document names. Such a
// terminal shows where the server will write its pane (`layouts.ts`). A document or a label can be missing, old,
// doubled or odd; every live terminal ends up in exactly one tab all the same.

import { closedIn, type Placed, placesIn, withoutTerminals, withPlaced } from "./document.ts";
import type { Node, Space, Tab } from "./own.ts";
import { isLeading } from "./team.ts";
import { type Json, json, list, number, text, type WireTerminal } from "./wire.ts";

/** The document of one machine's core; `machine` is `undefined` for the local one. */
export type LayoutDocument = {
	readonly machine: string | undefined;
	/** `undefined`: the core gives no document (it is away, or older than documents), so none can be written. */
	readonly version: number | undefined;
	readonly value: unknown;
};

/** What stands for the document of `machine` while there is none: its terminals show by their labels. */
export function withoutDocument(machine: string | undefined): LayoutDocument {
	return { machine, version: undefined, value: undefined };
}

/** A pane, or a part of a tab with others in it. */
type Item = Pane | Group;
type Pane = Omit<Node, "within" | "kind"> & { readonly kind: "pane" };
type Group = Omit<Node, "within" | "kind"> & {
	readonly kind: "row" | "column" | "stack";
	readonly children: readonly Item[];
};

type DraftTab = { readonly id: string; readonly name: string; readonly root: Group };
type DraftSpace = {
	readonly id: string;
	readonly name: string;
	readonly folder: string;
	readonly machine: string | undefined;
	readonly tabs: DraftTab[];
};

/** Deeper parts of a document are left out, and their terminals show in no space. */
const MAX_DEPTH = 32;

/** The id of the space for terminals that are in no space. */
const LOOSE = "loose";

/** Every terminal of `terminals` in exactly one tab. `here` is the name of the local machine. */
export function spacesOf(
	documents: readonly LayoutDocument[],
	terminals: ReadonlyMap<string, WireTerminal>,
	here: string,
): Space[] {
	const shown = new Set<string>();
	const spaces: DraftSpace[] = [];
	// A machine without a document has the labels only.
	const machines = new Set([...documents.map(({ machine }) => machine), ...[...terminals.keys()].map(machineOf)]);
	for (const machine of machines) {
		const value = json(documents.find((one) => one.machine === machine)?.value);
		const live = liveOn(machine, terminals.keys());
		const gone = [...placesIn(value).keys()].filter((terminal) => !live.has(terminal));
		// In this order, as the server writes it: a space keeps its name when its last terminal is replaced.
		const whole = withoutTerminals(withPlaced(value, placedOn(machine, terminals.values()), live), new Set(gone));
		for (const one of list(whole.spaces)) addSpace(spaces, json(one), machine, terminals, shown);
	}
	const loose = [...terminals.values()].sort(byStart).filter(({ address }) => !shown.has(address));
	return [
		...spaces
			.filter(({ tabs }) => tabs.length > 0)
			.map((space) => ({
				id: space.id,
				kind: "space" as const,
				name: nameOf(space, terminals),
				machine: space.machine ?? here,
				tabs: space.tabs.map(
					({ id, name, root }, index): Tab => ({
						id,
						name: name || shownNameOf(root, index, terminals),
						nodes: nodesOf(root),
					}),
				),
			})),
		...(loose.length === 0
			? []
			: [{ id: LOOSE, kind: "loose" as const, name: "", machine: "", tabs: loose.map(looseTab) }]),
	];
}

/** Those of `addresses` that are on `machine`, as it names them. */
export function liveOn(machine: string | undefined, addresses: Iterable<string>): ReadonlySet<string> {
	return new Set(
		[...addresses].filter((one) => machineOf(one) === machine).map((address) => unqualified(address, machine)),
	);
}

/** The terminals of `machine` that their labels put into a space, in the order of their starts. */
export function placedOn(machine: string | undefined, terminals: Iterable<WireTerminal>): Placed[] {
	return [...terminals]
		.filter(({ address, labels }) => machineOf(address) === machine && labels.space !== "")
		.sort(byStart)
		.map(({ address, parent, foreground, launchFolder, labels }) => ({
			terminal: unqualified(address, machine),
			parent: parent === undefined ? undefined : unqualified(parent, machine),
			folder: foreground?.folder || launchFolder,
			labels,
		}));
}

function looseTab({ address, name }: WireTerminal): Tab {
	const pane = { kind: "pane", share: 1, address, closed: false, front: false } as const;
	return { id: `${LOOSE}:${address}`, name: name || address, nodes: nodesOf(inRow(pane)) };
}

/** Adds a space of a document. One without an id, or with an id that is there already, adds nothing. */
function addSpace(
	spaces: DraftSpace[],
	value: Json,
	machine: string | undefined,
	terminals: ReadonlyMap<string, WireTerminal>,
	shown: Set<string>,
): void {
	const id = qualified(text(value.id), machine);
	if (text(value.id) === "" || spaces.some((space) => space.id === id)) return;
	const space: DraftSpace = { id, name: text(value.name), folder: text(value.folder), machine, tabs: [] };
	// In the list before its tabs: a tab id that comes twice, also in one space, counts once.
	spaces.push(space);
	for (const one of list(value.tabs)) {
		const tab = json(one);
		const tabId = qualified(text(tab.id), machine);
		if (text(tab.id) === "" || spaces.some(({ tabs }) => tabs.some((other) => other.id === tabId))) continue;
		const reading = { machine, terminals, shown, closed: closedIn(tab) };
		const item = itemOf(json(tab.root), reading, false, 0);
		if (item === undefined) continue;
		space.tabs.push({ id: tabId, name: text(tab.name), root: item.kind === "pane" ? inRow(item) : item });
	}
}

/** What the parts of one tab are read with. */
type Reading = {
	readonly machine: string | undefined;
	readonly terminals: ReadonlyMap<string, WireTerminal>;
	/** The terminals that have their place. */
	readonly shown: Set<string>;
	/** The closed views of the tab. */
	readonly closed: ReadonlySet<string>;
};

/** A part of a document's tab with its live terminals, each only where it comes first; `undefined` without any. */
function itemOf(node: Json, reading: Reading, front: boolean, depth: number): Item | undefined {
	const weight = number(json(node.size).weight);
	const share = weight !== undefined && weight > 0 ? weight : 1;
	switch (node.type) {
		case "block": {
			const { machine, terminals, shown, closed } = reading;
			const terminal = text(json(node.content).terminal);
			const address = qualified(terminal, machine);
			if (terminal === "" || !terminals.has(address) || shown.has(address)) return undefined;
			shown.add(address);
			return { kind: "pane", share, address, closed: closed.has(terminal), front };
		}
		case "row":
		case "column":
		case "stack": {
			if (depth === MAX_DEPTH) return undefined;
			const children = list(node.children).flatMap((one) => {
				const child = json(one);
				const inFront = node.type === "stack" && child.id === node.active;
				return itemOf(child, reading, inFront, depth + 1) ?? [];
			});
			return children.length === 0
				? undefined
				: { kind: node.type, share, address: "", closed: false, front, children };
		}
		default:
			return undefined;
	}
}

function inRow(pane: Pane): Group {
	return { kind: "row", share: 1, address: "", closed: false, front: false, children: [pane] };
}

function panesIn(item: Item): string[] {
	return item.kind === "pane" ? [item.address] : item.children.flatMap(panesIn);
}

/** The items as a list, each parent before its children. */
function nodesOf(root: Group): Node[] {
	const nodes: Node[] = [];
	const add = (item: Item, within: number | null): void => {
		const at = nodes.length;
		const { kind, share, address, closed, front } = item;
		nodes.push({ within, kind, share, address, closed, front });
		if (item.kind !== "pane") for (const child of item.children) add(child, at);
	};
	add(root, null);
	return nodes;
}

/**
 * A space's own name; else the one in the `where` label of its first terminal, which Herdr writes after the repository
 * of that terminal; else its folder.
 */
function nameOf({ name, folder, tabs, id }: DraftSpace, terminals: ReadonlyMap<string, WireTerminal>): string {
	if (name !== "") return name;
	const where = terminals.get(panesIn(tabs[0]!.root)[0]!)?.labels.where ?? "";
	return projectName(where, folder, id);
}

/** Herdr's name when the layout has none, also after the last terminal closed. */
export function projectName(where: string, folder: string, id: string): string {
	const end = where.lastIndexOf(" / ");
	return (end > 0 ? where.slice(0, end) : folder.split("/").findLast((part) => part !== "")) || id;
}

/** What a tab without a name shows, only on the page: "coordinator" while one runs in it, else its number, as in Herdr. */
function shownNameOf(root: Group, index: number, terminals: ReadonlyMap<string, WireTerminal>): string {
	const leads = panesIn(root).some((address) => isLeading(terminals.get(address)!.labels.role));
	return leads ? "coordinator" : `${index + 1}`;
}

/** An id or a terminal as this core names it: those of another machine start with the machine's name. */
export function qualified(id: string, machine: string | undefined): string {
	return machine === undefined ? id : `${machine}/${id}`;
}

/** An id or a terminal as its own machine names it. */
export function unqualified(id: string, machine: string | undefined): string {
	return machine !== undefined && id.startsWith(`${machine}/`) ? id.slice(machine.length + 1) : id;
}

/** The machine in an address (`laptop/t7`); `undefined` for the local one. */
export function machineOf(address: string): string | undefined {
	const slash = address.lastIndexOf("/");
	return slash < 0 ? undefined : address.slice(0, slash);
}

/** The order in which the terminals started; hc counts its addresses in base 36. */
function byStart(a: WireTerminal, b: WireTerminal): number {
	return a.created - b.created || countOf(a.address) - countOf(b.address) || (a.address < b.address ? -1 : 1);
}

function countOf(address: string): number {
	return Number.parseInt(address.slice(address.lastIndexOf("/") + 2), 36) || 0;
}
