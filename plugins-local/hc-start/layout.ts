// Herdr's shared layout: the document `herdr-app` in each core, with the spaces, their tabs and the panes in them.
// Herdr owns its form. A change here keeps every member that it does not know, and is written only over the version
// that it was made from, as a second Herdr window does it.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import { type Call, CoreRefusal, checkCore, type Json, json, list, text } from "./core.ts";

/** The document's name in the core. */
const DOCUMENT = "herdr-app";

/**
 * The members that Herdr knows on a part of a tab (`Node` in its `layout.rs`), without `floating`. They go with the part,
 * as in Herdr. Any other one is of a newer Herdr, and then the part stays (the same list as in `hc-window/document.ts`).
 */
const NODE_MEMBERS: ReadonlySet<string> = new Set(
	[
		"id cloned_from options type content children active header size min max hidden title background border radius",
		"corners shadow padding focus gap divider movable closable resizable titlebar traffic_lights preview",
		"terminal_menu link_handlers toast window_drag window_blur theme colors font font_size font_weight",
		"font_weight_bold terminal_line_height terminal_cell_width terminal_scroll_speed ui_font terminal_padding",
		"terminal_opacity",
	].flatMap((line) => line.split(" ")),
);

/** The member of a tab that names its closed views, by terminal: `tenant.hc-window` writes it (`document.ts`). */
const CLOSED = "roam.closed";

/** Where a terminal is in the layout; the ids are those of its own machine. */
export type Pane = {
	readonly space: string;
	readonly tab: string;
	readonly pane: string;
	/** The name of its pane, or `""`. */
	readonly title: string;
	/** Whether it is the only pane of its tab. */
	readonly alone: boolean;
	/** What would go away with its tab when it leaves as the last tiled pane; `undefined`: nothing. */
	readonly loses: Loss | undefined;
};

/** `floating`: panes that float over the tab or a part of it. `newer`: a member of a part that Herdr does not know. */
type Loss = "floating" | "newer";

/** The layout of a machine. */
export type Layout = { readonly version: number; readonly value: Json };

/** What was read of a machine: its layout (`undefined`: none), and before that whose name it was (`coreOf`). */
export type LayoutRead = { readonly core: string | null | undefined; readonly layout: Layout | undefined };

/** Reads the layout of `machine` (`null`: here). */
export async function layoutOf(call: Call, machine: string | null): Promise<Layout> {
	const { version, value } = await call("doc.get", { name: DOCUMENT, on: machine });
	return { version: typeof version === "number" ? version : 0, value: json(value) };
}

/** Its spaces in their order, as the document holds them. */
export function spacesOf({ value }: Layout): readonly Json[] {
	return list(value.spaces).map(json);
}

/** The place of each terminal that has a pane, by its address on that machine. */
export function panesOf(layout: Layout): ReadonlyMap<string, Pane> {
	const places = new Map<string, Pane>();
	for (const space of spacesOf(layout))
		for (const tab of list(space.tabs).map(json)) {
			const blocks = blocksOf(json(tab.root));
			for (const block of blocks) {
				const terminal = text(json(block.content).terminal);
				if (terminal === "") continue;
				places.set(terminal, {
					space: text(space.id),
					tab: text(tab.id),
					pane: text(block.id),
					title: text(block.title),
					alone: blocks.length === 1,
					loses: blocks.length === 1 ? lossOf(tab, block) : undefined,
				});
			}
		}
	return places;
}

/** The most tries of a change: each lost one means that a Herdr window wrote in between. */
const TRIES = 4;

/**
 * Changes the layout of `machine`: `change` gets the newest one and answers what to write, or `undefined` for nothing.
 * It is asked again when somebody else wrote in between. A layout that was just read is for the first try.
 * hc takes a machine by its name only, and the layout of another computer can have the same version: so its id is
 * compared after each answer of `change`, directly before the write (`checkCore`). When the name goes to another
 * computer and back while a layout is read, this does not see it: hc has no read or write that is bound to a computer.
 */
export async function changeLayout(
	call: Call,
	machine: string | null,
	change: (layout: Layout) => Json | undefined,
	{ core, layout: first }: LayoutRead,
): Promise<void> {
	for (let left = TRIES; ; left--) {
		const layout = (left === TRIES ? first : undefined) ?? (await layoutOf(call, machine));
		const value = change(layout);
		await checkCore(call, machine, core);
		if (value === undefined) return;
		try {
			await call("doc.set", { name: DOCUMENT, on: machine, version: layout.version, value });
			return;
		} catch (error) {
			if (!(error instanceof CoreRefusal && error.kind === "conflict") || left === 1) throw error;
		}
	}
}

/** Whether each part of the layout has a form that is known here. In another one, a pane can be missed. */
export function isKnown({ value }: Layout): boolean {
	return list(value.spaces).every((space) => {
		const { tabs = [] } = json(space);
		return isObject(space) && Array.isArray(tabs) && tabs.every(isKnownTab);
	});
}

/** Whether anything in the layout names `terminal`, at any depth: also a list of floating panes, whose form is not settled. */
export function isNamed({ value }: Layout, terminal: string): boolean {
	const names = (part: unknown): boolean =>
		Array.isArray(part)
			? part.some(names)
			: json(part).terminal === terminal || Object.values(json(part)).some(names);
	return names(value.spaces);
}

/**
 * Whether the tab `id` has only parts that are known here; also true when there is no such tab. A pane in another part,
 * of a newer Herdr, is not seen here: the tab can look empty.
 */
export function hasKnownTab(layout: Layout, id: string): boolean {
	return spacesOf(layout)
		.flatMap(({ tabs }) => list(tabs).map(json))
		.every((tab) => tab.id !== id || isKnownTab(tab));
}

/**
 * The layout without the pane `at`, whose tab must be a known one (`hasKnownTab`) and lose nothing (`Pane.loses`). An
 * empty tab goes with its last pane, and a space with its last tab, as in Herdr.
 */
export function withoutPane({ value }: Layout, at: Pane): Json {
	const spaces = list(value.spaces).flatMap((space) => {
		if (text(json(space).id) !== at.space) return [space];
		const tabs = list(json(space).tabs).flatMap((tab) => {
			if (text(json(tab).id) !== at.tab) return [tab];
			const root = collapsed(withoutNode(rowOf(json(tab)), at.pane));
			return blocksOf(root).length === 0 ? [] : [{ ...json(tab), root }];
		});
		return tabs.length === 0 ? [] : [{ ...json(space), tabs }];
	});
	return { ...value, spaces };
}

/** The layout with `name` for the tab of `at` when it is alone there, else for its pane. */
export function withName(layout: Layout, at: Pane, name: string): Json {
	if (at.alone) return withTabName(layout, at.tab, name);
	return withTab(layout, at.tab, (tab) => ({ ...tab, root: withTitle(json(tab.root), at.pane, name) }));
}

/** The layout with `name` for the tab with the id `id`. */
export function withTabName(layout: Layout, id: string, name: string): Json {
	return withTab(layout, id, (tab) => ({ ...tab, name }));
}

/** The block of a new pane for `terminal`. */
export function newBlock(pane: string, terminal: string): Json {
	return { id: pane, type: "block", content: { terminal } };
}

/** The block of the pane `at` with all that it holds, to put it elsewhere: only its share of the old place is left out. */
export function blockAt(layout: Layout, at: Pane): Json {
	const tabs = spacesOf(layout).flatMap(({ tabs }) => list(tabs).map(json));
	const blocks = tabs.filter(({ id }) => id === at.tab).flatMap(({ root }) => blocksOf(json(root)));
	const { size: _size, ...block } = json(blocks.find(({ id }) => id === at.pane));
	return block;
}

/** Whether a block has something that the block of a new pane for its terminal would not have; its title does not count. */
export function holdsMore(block: Json): boolean {
	const { id: _id, type: _type, content, title: _title, ...others } = block;
	return Object.keys(others).length > 0 || Object.keys(json(content)).some((name) => name !== "terminal");
}

/**
 * The layout with the pane `added` beside or below the pane `at`, or the highest stack around it, which the page of
 * `tenant.hc-window` shows as one view with tabs: the two get equal parts of its room there. `live`: the terminals of the machine
 * that run.
 */
export function withPaneBeside(
	layout: Layout,
	at: Pane,
	side: "right" | "down",
	added: Json,
	live: ReadonlySet<string>,
): Json {
	const type = side === "right" ? "row" : "column";
	return withTab(layout, at.tab, (tab) => {
		const closed = new Set(list(tab[CLOSED]).map(text));
		const shows = (node: Json) =>
			blocksOf(node)
				.map((block) => text(json(block.content).terminal))
				.some((terminal) => live.has(terminal) && !closed.has(terminal));
		const root = json(tab.root);
		const target = framesOf(root).find((frame) => blocksOf(frame).some(({ id }) => id === at.pane));
		return target === undefined ? tab : { ...tab, root: splitAt(root, target, type, added, shows) };
	});
}

/**
 * The layout with the pane `added` at the right end of the tab `tab` of a space, or in a new tab `tab` (`isNew`) at the
 * end of the space. `undefined`: it has no such space or tab, or its tabs have a form that is not known here.
 */
export function withPaneIn(
	layout: Layout,
	{ space, tab, isNew }: { readonly space: string; readonly tab: string; readonly isNew: boolean },
	added: Json,
): Json | undefined {
	const home = spacesOf(layout).find(({ id }) => id === space);
	if (home === undefined || !(home.tabs === undefined || Array.isArray(home.tabs))) return undefined;
	if (!isNew) {
		if (!list(home.tabs).some((one) => json(one).id === tab)) return undefined;
		return withTab(layout, tab, (one) => {
			const root = json(one.root);
			const next =
				root.type === "row"
					? { ...root, children: [...list(root.children), added] }
					: { id: `s:${text(added.id)}`, type: "row", children: [root, added] };
			return { ...one, root: next };
		});
	}
	const tabs = [...list(home.tabs), { id: tab, name: "", root: { id: tab, type: "row", children: [added] } }];
	const spaces = list(layout.value.spaces).map((one) => (one === home ? { ...home, tabs } : one));
	return { ...layout.value, spaces };
}

/**
 * The layout with a new tab for `terminal` just after the tab `after`, as Herdr puts the one that it opens; a tab with
 * this id that is there already moves to that place. `undefined`: nothing to change, no tab `after`, or the terminal has
 * another place already.
 */
export function withTabAfter(
	layout: Layout,
	after: string,
	{ id, pane, terminal }: { readonly id: string; readonly pane: string; readonly terminal: string },
): Json | undefined {
	const spaces = spacesOf(layout);
	const home = spaces.find(({ tabs }) => list(tabs).some((tab) => json(tab).id === after));
	if (home === undefined) return undefined;
	const tabs = list(home.tabs);
	const children = [{ id: pane, type: "block", content: { terminal } }];
	const there = tabs.find((tab) => json(tab).id === id);
	if (there === undefined && isNamed(layout, terminal)) return undefined;
	const own = there ?? { id, name: "", root: { id, type: "row", children } };
	const others = tabs.filter((tab) => tab !== own);
	const at = others.findIndex((tab) => json(tab).id === after) + 1;
	if (tabs[at] === own) return undefined;
	const next = { ...home, tabs: others.toSpliced(at, 0, own) };
	return { ...layout.value, spaces: list(layout.value.spaces).map((space) => (space === home ? next : space)) };
}

function withTab({ value }: Layout, id: string, change: (tab: Json) => Json): Json {
	const isIt = (tab: unknown) => json(tab).id === id;
	const spaces = list(value.spaces).map((space) => {
		const tabs = list(json(space).tabs);
		// The others stay as they are, also in a form that is not known here.
		if (!tabs.some(isIt)) return space;
		return { ...json(space), tabs: tabs.map((tab) => (isIt(tab) ? change(json(tab)) : tab)) };
	});
	return { ...value, spaces };
}

/** The root of a tab as Herdr has it, a row or a column: another writer's pane or stack goes into one. */
function rowOf({ id, root }: Json): Json {
	const node = json(root);
	return node.type === "row" || node.type === "column" ? node : { id, type: "row", children: [node] };
}

function isObject(value: unknown): boolean {
	return json(value) === value;
}

function isKnownTab(tab: unknown): boolean {
	const { root } = json(tab);
	return isObject(tab) && (root === undefined || isKnownNode(root));
}

function isKnownNode(node: unknown): boolean {
	const { type, children } = json(node);
	if (type === "block") return true;
	const isParent = type === "row" || type === "column" || type === "stack";
	return isParent && Array.isArray(children) && children.every(isKnownNode);
}

/** What goes away with `tab` when its last tiled pane `block` leaves with all that this one holds itself. */
function lossOf(tab: Json, block: Json): Loss | undefined {
	const parts = partsOf(json(tab.root)).filter((part) => part !== block);
	if (hasFloating(tab) || parts.some(hasFloating)) return "floating";
	return parts.some(holdsUnknown) ? "newer" : undefined;
}

/** Whether something floats over a tab or a part of it. The form of the list is not settled: only an empty one is none. */
function hasFloating({ floating }: Json): boolean {
	return floating !== undefined && floating !== null && !(Array.isArray(floating) && floating.length === 0);
}

function holdsUnknown(part: Json): boolean {
	return Object.keys(part).some((name) => name !== "floating" && !NODE_MEMBERS.has(name));
}

/** A part of a tab and all parts in it; what a pane holds is its own. */
function partsOf(node: Json): readonly Json[] {
	return isLeaf(node) ? [node] : [node, ...list(node.children).flatMap((child) => partsOf(json(child)))];
}

function blocksOf(node: Json): readonly Json[] {
	return node.type === "block" ? [node] : list(node.children).flatMap((child) => blocksOf(json(child)));
}

/** The parts that the page shows as one view each: the highest stacks, and the other panes. */
function framesOf(node: Json): readonly Json[] {
	if (node.type === "block" || node.type === "stack") return [node];
	return list(node.children).flatMap((child) => framesOf(json(child)));
}

function withTitle(node: Json, pane: string, name: string): Json {
	if (node.id === pane) {
		const { title: _title, ...rest } = node;
		return name === "" ? rest : { ...rest, title: name };
	}
	if (isLeaf(node)) return node;
	const children = list(node.children).map((child) => (isObject(child) ? withTitle(json(child), pane, name) : child));
	return { ...node, children };
}

/**
 * Splits as Herdr does: the new pane takes half of the share of `target` in a parent of the same direction,
 * else the two share its place in a new part, which gets its id from the new pane. They get such a part also in a parent
 * of the same direction when half of a share is not half of the room (the same rule as in `hc-window/document.ts`). The
 * target is the node itself, because an id can be missing or doubled, and no part of a stack (`framesOf`).
 */
function splitAt(node: Json, target: Json, type: "row" | "column", added: Json, shows: (node: Json) => boolean): Json {
	if (node === target) {
		const { size, ...old } = node;
		return { id: `s:${added.id}`, type, children: [old, added], ...(size === undefined ? {} : { size }) };
	}
	if (isLeaf(node)) return node;
	const children = list(node.children).map(json);
	const at = children.indexOf(target);
	if (at >= 0 && node.type === type && !hasMoreRoom(children, at, shows)) {
		const old = children[at]!;
		const size = { weight: shareOf(old) / 2 };
		return { ...node, children: children.toSpliced(at, 1, { ...old, size }, { ...added, size }) };
	}
	return { ...node, children: children.map((child) => splitAt(child, target, type, added, shows)) };
}

/**
 * Whether the part `at` of a row or column can have another room on the page than its own share: it has a size in pixels,
 * or it is beside parts that do not show, whose room goes to the view next to them.
 */
function hasMoreRoom(children: readonly Json[], at: number, shows: (node: Json) => boolean): boolean {
	const next = children[at + 1];
	return (
		weightOf(children[at]!) === undefined ||
		(next !== undefined && !shows(next)) ||
		(at > 0 && !children.slice(0, at).some(shows))
	);
}

/**
 * Removes as Herdr does: the share of a removed pane goes to the one before it, else to the next,
 * and a stack shows the pane that comes into its place, else the last one.
 */
function withoutNode(node: Json, id: string): Json {
	if (isLeaf(node)) return node;
	const children = list(node.children).map(json);
	const at = children.findIndex((child) => child.id === id);
	if (at < 0) return { ...node, children: children.map((child) => withoutNode(child, id)) };
	const gone = node.type === "stack" ? undefined : weightOf(children[at]!);
	const heir = Math.max(0, at - 1);
	const left = children.toSpliced(at, 1).map((child, index) => {
		const own = weightOf(child);
		if (index !== heir || gone === undefined || own === undefined) return child;
		return { ...child, size: { weight: own + gone } };
	});
	if (node.type !== "stack" || node.active !== id) return { ...node, children: left };
	return { ...node, children: left, active: (left[at] ?? left.at(-1))?.id };
}

/** Whether a part has no parts of Herdr in it. A pane can have `children` too: those are of its mod, and stay as they are. */
function isLeaf(node: Json): boolean {
	return node.type === "block" || !Array.isArray(node.children);
}

/** A pane's share of its row or column; `undefined`: it has a size in pixels. */
function weightOf({ size }: Json): number | undefined {
	if (size === undefined || size === null) return 1;
	const { weight } = json(size);
	return typeof weight === "number" ? weight : undefined;
}

/** A share as Herdr counts it when it needs one for each: a size in pixels is one share. */
function shareOf(node: Json): number {
	const weight = weightOf(node);
	return weight !== undefined && weight > 0 ? weight : 1;
}

/**
 * Tidies up as Herdr does: an empty row or column goes, and one with one child gives way to it. One that something floats
 * over, or with a member that Herdr does not know, stays: Herdr has no rule that keeps them.
 */
function collapsed(node: Json): Json {
	if (isLeaf(node)) return node;
	const children = list(node.children).map((child) => collapsed(json(child)));
	if (node.type === "stack") return { ...node, children };
	const kept = children.flatMap((child) => {
		if ((child.type !== "row" && child.type !== "column") || hasFloating(child) || holdsUnknown(child))
			return [child];
		const inner = list(child.children).map(json);
		if (inner.length === 0) return [];
		if (inner.length > 1) return [child];
		const { size: _size, ...only } = inner[0]!;
		return [child.size === undefined ? only : { ...only, size: child.size }];
	});
	return { ...node, children: kept };
}
