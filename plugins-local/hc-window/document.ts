// Changes of Herdr's shared layout, the document `herdr-app` of a machine's core: a view moved, swapped, resized,
// stacked, closed or opened, a pane for a new terminal, and the panes of ended ones taken out. Herdr owns the form, and the
// steps here follow its own. Every member that is not known here stays as it is. The ids and terminals are those of the
// document's own machine.
//
// Parts from a fork of Herdr (Apache-2.0, see plugins-local/hc-chat/engine/LICENSE), changed for Pi Roam.

import { randomUUID } from "node:crypto";
import type { Change } from "./own.ts";
import { type Json, json, type Labels, list, number, text } from "./wire.ts";

/** A live terminal that its labels put into a space, as its own machine names it. */
export type Placed = {
	readonly terminal: string;
	readonly parent: string | undefined;
	readonly folder: string;
	readonly labels: Labels;
};

/**
 * The member of a tab that names its closed views, by terminal. It is of this plugin: Herdr keeps the members of a tab
 * that it does not know, and goes on to show these panes. So a closed view keeps its place, and no window takes its
 * terminal for a new one.
 */
const CLOSED = "roam.closed";

/** The start of the id of a stack made here: such a stack goes when one view is left, one of Herdr stays. */
const OWN_STACK = "roam-stack:";

/** The longest name of a tab from a label. */
const MAX_NAME = 64;

/** The shape that Herdr takes for a tab when it looks for the roomiest pane. */
const TAB_SHAPE = { width: 16, height: 10 };

/** Terminal cells are about twice as high as wide: up from here a pane is wide enough for two side by side. */
const WIDE = 1.1;

/** The smallest part of two neighbours' room that a resize leaves for one of them: none may go to 0. */
const MIN_PART = 0.01;

/**
 * The members that Herdr knows on a part of a tab (`Node` in its `layout.rs`), without `floating`. They go with the part,
 * as in Herdr. Any other one is of a newer Herdr, and then the part stays.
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

/** Where a pane is: the ids of its space and its tab. */
export type PanePlace = { readonly space: string; readonly tab: string };

/**
 * The document that a core gave, to change it: none yet is an empty one. `undefined`: it is no list of spaces, so it
 * must not be written. Herdr leaves such a document alone too.
 */
export function layoutIn(value: unknown): Json | undefined {
	if (value === null || value === undefined) return { spaces: [] };
	const layout = json(value);
	return Array.isArray(layout.spaces) ? layout : undefined;
}

/** Whether each part of the document has a form that is known here. In another one, a pane can be missed. */
export function isKnown(value: Json): boolean {
	return list(value.spaces).every((space) => {
		const { tabs = [] } = json(space);
		return isObject(space) && Array.isArray(tabs) && tabs.every(isKnownTab);
	});
}

/** Whether the tab `id` has a form that is known here; also true when there is no such tab. */
export function hasKnownTab(value: Json, id: string): boolean {
	return list(value.spaces)
		.flatMap((space) => list(json(space).tabs))
		.every((tab) => json(tab).id !== id || isKnownTab(tab));
}

/** Whether a terminal has more than one pane in the tab `id`. The page shows the first one only. */
export function isDoubled(value: Json, id: string, terminal: string): boolean {
	const tabs = list(value.spaces).flatMap((space) => list(json(space).tabs).map(json));
	return tabs.some((tab) => tab.id === id && paned(tab).filter((one) => one === terminal).length > 1);
}

/** The terminals that have a pane in the document, each with its first place. */
export function placesIn(value: Json): ReadonlyMap<string, PanePlace> {
	const places = new Map<string, PanePlace>();
	for (const space of list(value.spaces).map(json))
		for (const tab of list(space.tabs).map(json))
			for (const terminal of paned(tab))
				if (!places.has(terminal)) places.set(terminal, { space: text(space.id), tab: text(tab.id) });
	return places;
}

/**
 * The terminals that a `floating` list of a tab, or of a part of it, names. A newer Herdr can show them over the tiled
 * panes. The form of such a list is not settled, so each member `terminal` in it counts.
 */
export function floatingIn(value: Json): ReadonlySet<string> {
	const listsOf = (node: Json): unknown[] => [
		node.floating,
		...list(node.children).flatMap((child) => listsOf(json(child))),
	];
	const tabs = list(value.spaces).flatMap((space) => list(json(space).tabs).map(json));
	return new Set(tabs.flatMap((tab) => [tab.floating, ...listsOf(json(tab.root))]).flatMap(named));
}

/** The closed views of a tab, by terminal. */
export function closedIn(tab: Json): ReadonlySet<string> {
	return new Set(list(tab[CLOSED]).map(text));
}

/**
 * The document with a pane for each of `terminals` that has none, in the order given, where its labels put it: as each
 * Herdr window does it, with the same ids.
 */
export function withPlaced(value: Json, terminals: readonly Placed[]): Json {
	const there = placesIn(value);
	return terminals.filter(({ terminal }) => !there.has(terminal)).reduce(placed, value);
}

/**
 * The document without the panes of `terminals`. A tab goes with its last pane, and a space with its last tab. A pane or
 * a tab that holds more than Herdr's rule tells about stays (`holdsMore`). The same document when nothing goes.
 */
export function withoutTerminals(value: Json, terminals: ReadonlySet<string>): Json {
	if (terminals.size === 0) return value;
	const goes = (block: Json) => terminals.has(terminalOf(block)) && !holdsMore(block);
	const hasGoing = (tab: unknown) => blocksOf(json(json(tab).root)).some(goes);
	const all = list(value.spaces);
	if (!all.some((space) => list(json(space).tabs).some(hasGoing))) return value;
	const spaces = all.flatMap((one) => {
		const space = json(one);
		const before = list(space.tabs);
		if (!before.some(hasGoing)) return [one];
		const tabs = before.flatMap((each) => {
			if (!hasGoing(each)) return [each];
			const tab = json(each);
			const root = withoutBlocks(rowOf(tab), goes);
			// What floats over the tiled panes would go away with the tab.
			if (blocksOf(root).length === 0 && !hasFloating(tab) && !partsOf(root).some(holdsMore)) return [];
			return [{ ...tab, root: collapsed(root) }];
		});
		return tabs.length === 0 ? [] : [{ ...space, tabs }];
	});
	return { ...value, spaces };
}

/** The document with `change` made in the tab `id`; `undefined` when a view that it names is not in that tab. */
export function withChange(value: Json, id: string, change: Change): Json | undefined {
	const spaces = list(value.spaces);
	for (const [at, one] of spaces.entries()) {
		const space = json(one);
		const tabs = list(space.tabs);
		for (const [index, each] of tabs.entries()) {
			const tab = json(each);
			if (tab.id !== id) continue;
			const next = changed({ ...tab, root: rowOf(tab) }, change);
			// An id that comes twice counts where it is first with these views, as on the page.
			if (next !== undefined)
				return { ...value, spaces: spaces.with(at, { ...space, tabs: tabs.with(index, next) }) };
		}
	}
	return undefined;
}

/** The terminals that `value` names at any depth. */
function named(value: unknown): string[] {
	if (Array.isArray(value)) return value.flatMap(named);
	const { terminal, ...others } = json(value);
	return [text(terminal), ...Object.values(others).flatMap(named)].filter((name) => name !== "");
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
	switch (type) {
		case "block":
			return true;
		case "row":
		case "column":
		case "stack":
			return Array.isArray(children) && children.every(isKnownNode);
		default:
			return false;
	}
}

/** A tab's name from a label, as Herdr cleans it: one line without control characters. */
function cleanName(name: string): string {
	const words = name.replace(/\p{Cc}/gu, " ").split(/\s+/u);
	return Array.from(words.filter((word) => word !== "").join(" "))
		.slice(0, MAX_NAME)
		.join("");
}

function changed(tab: Json, change: Change): Json | undefined {
	const root = json(tab.root);
	const inside = new Set(paned(tab));
	switch (change.kind) {
		case "close":
		case "open": {
			if (!change.views.every((view) => inside.has(view))) return undefined;
			const closed = new Set(closedIn(tab));
			for (const view of change.views)
				if (change.kind === "close") closed.add(view);
				else closed.delete(view);
			return withClosed(
				tab,
				[...closed].filter((view) => inside.has(view)),
			);
		}
		case "resize": {
			const next = resized(root, change, closedIn(tab));
			return next === undefined ? undefined : { ...tab, root: next };
		}
		case "split": {
			const { view, beside, side } = change;
			const pane = blockOf(root, view);
			if (pane === undefined || view === beside || !inside.has(beside)) return undefined;
			const rest = withoutPane(root, pane);
			const { size: _size, ...added } = pane;
			const at = { target: frameOf(rest, beside)!, before: side === "left" || side === "top" };
			const type = side === "left" || side === "right" ? "row" : "column";
			return { ...tab, root: splitAt(rest, at, type, added, `s${freshId()}`) };
		}
		case "swap": {
			const [one, two] = [blockOf(root, change.view), blockOf(root, change.other)];
			if (one === undefined || two === undefined || one === two) return undefined;
			return { ...tab, root: swapped(root, one, two) };
		}
		case "stack": {
			const { view, onto, before } = change;
			const pane = blockOf(root, view);
			if (pane === undefined || view === onto || !inside.has(onto)) return undefined;
			const rest = withoutPane(root, pane);
			const { size: _size, ...added } = pane;
			const frame = frameOf(rest, onto)!;
			return { ...tab, root: replaced(rest, frame, stacked(frame, added, before)) };
		}
	}
}

function withClosed(tab: Json, closed: readonly string[]): Json {
	const { [CLOSED]: _closed, ...rest } = tab;
	return closed.length === 0 ? rest : { ...rest, [CLOSED]: closed };
}

/** `frame`, a stack or a pane, as a stack with `added` in front of the view `before`, or at its end. */
function stacked(frame: Json, added: Json, before: string | null): Json {
	if (frame.type !== "stack") {
		const { size, ...old } = frame;
		return {
			id: `${OWN_STACK}${freshId()}`,
			type: "stack",
			children: terminalOf(old) === before ? [added, old] : [old, added],
			active: added.id,
			// Herdr's own line of tabs: without a header its window shows one view and no way to the others.
			header: { content: "tabs" },
			...(size === undefined ? {} : { size }),
		};
	}
	const children = list(frame.children).map(json);
	const at = children.findIndex((child) => before !== null && blockOf(child, before) !== undefined);
	return { ...frame, children: children.toSpliced(at < 0 ? children.length : at, 0, added), active: added.id };
}

/** The document with a pane for a terminal that has none. */
function placed(value: Json, { terminal, parent, folder, labels }: Placed): Json {
	const spaces = list(value.spaces).map(json);
	const used = new Set(
		spaces.flatMap((space) => [
			space.id,
			...list(space.tabs)
				.map(json)
				.flatMap((tab) => [tab.id, ...partsOf(json(tab.root)).map(({ id }) => id)]),
		]),
	);
	/** The same id on every screen that places it, so two of them write the same document. */
	const idFor = (prefix: string) => {
		const base = `adopt:${prefix}:${terminal}`;
		let id = base;
		for (let count = 1; used.has(id); count++) id = `${base}:${count}`;
		return id;
	};
	const pane = { id: idFor("p"), type: "block", content: { terminal } };
	const tabId = labels.tab || idFor("tb");
	const row = { id: tabId, type: "row", children: [pane] };
	const newTab = { id: tabId, name: labels.tab === "" ? "" : cleanName(labels.tabName), root: row };
	const home = spaces.find(({ id }) => id === labels.space);
	if (home === undefined && !spaces.some(({ tabs }) => list(tabs).some((tab) => json(tab).id === tabId)))
		return { ...value, spaces: [...spaces, { id: labels.space, name: "", folder, tabs: [newTab] }] };
	const holder = spaces.find(({ tabs }) => list(tabs).some((tab) => json(tab).id === tabId));
	if (holder === undefined)
		return {
			...value,
			spaces: spaces.map((space) => (space === home ? { ...space, tabs: [...list(space.tabs), newTab] } : space)),
		};
	const tabs = list(holder.tabs);
	const at = tabs.findIndex((tab) => json(tab).id === tabId);
	const before = json(tabs[at]);
	// A terminal that comes back to a tab shows there, also when its view was closed before it left.
	const tab = withClosed(
		before,
		[...closedIn(before)].filter((view) => view !== terminal),
	);
	const root = rowOf(tab);
	const to = targetIn(root, labels.split, parent);
	const next = {
		...tab,
		root:
			to === undefined
				? { ...root, children: [...list(root.children), pane] }
				: splitAt(root, { target: to.target, before: false }, to.type, pane, idFor("s")),
	};
	return {
		...value,
		spaces: spaces.map((space) => (space === holder ? { ...space, tabs: tabs.toSpliced(at, 1, next) } : space)),
	};
}

/** The pane that a new one splits, and the side: right of the last pane when no label says more. */
function targetIn(
	root: Json,
	split: string,
	parent: string | undefined,
): { readonly target: Json; readonly type: "row" | "column" } | undefined {
	const panes = blocksOf(root);
	const last = panes.at(-1);
	if (last === undefined) return undefined;
	switch (split) {
		case "right":
		case "down": {
			const beside = panes.find((pane) => parent !== undefined && terminalOf(pane) === parent) ?? last;
			return { target: beside, type: split === "right" ? "row" : "column" };
		}
		case "auto":
			return roomiest(root) ?? { target: last, type: "row" };
		default:
			return { target: last, type: "row" };
	}
}

/** The visible pane with the largest area, the first of equals, and the side that keeps it readable. */
function roomiest(root: Json): { readonly target: Json; readonly type: "row" | "column" } | undefined {
	let best: { readonly target: Json | undefined; readonly width: number; readonly height: number } = {
		target: undefined,
		width: 0,
		height: 0,
	};
	const visit = (node: Json, width: number, height: number): void => {
		if (node.type === "block") {
			if (width * height > best.width * best.height * 1.0001) best = { target: node, width, height };
			return;
		}
		const shown = list(node.children)
			.map(json)
			.filter(({ hidden }) => hidden !== true);
		if (node.type === "stack") {
			const front = shown.find(({ id }) => id === node.active) ?? shown[0];
			if (front !== undefined) visit(front, width, height);
			return;
		}
		const total = shown.reduce((sum, child) => sum + shareOf(child), 0);
		for (const child of shown) {
			const part = shareOf(child) / total;
			if (node.type === "row") visit(child, width * part, height);
			else visit(child, width, height * part);
		}
	};
	visit(root, TAB_SHAPE.width, TAB_SHAPE.height);
	if (best.target === undefined) return undefined;
	return { target: best.target, type: best.width > WIDE * best.height ? "row" : "column" };
}

/**
 * Splits as Herdr does: `added` takes half of the share of `target` in a parent of the same direction, else
 * the two share its place in a new part with the id `wrapper`. `before`: in front of the target. The target is the node
 * itself: an id can be missing or doubled.
 */
function splitAt(
	node: Json,
	at: { readonly target: Json; readonly before: boolean },
	type: "row" | "column",
	added: Json,
	wrapper: string,
): Json {
	if (node === at.target) {
		const { size, ...old } = node;
		const children = at.before ? [added, old] : [old, added];
		return { id: wrapper, type, children, ...(size === undefined ? {} : { size }) };
	}
	if (isLeaf(node)) return node;
	const children = list(node.children).map(json);
	const index = children.indexOf(at.target);
	if (index >= 0 && node.type === type) {
		const old = children[index]!;
		const weight = weightOf(old);
		const size = { weight: (weight ?? 1) / 2 };
		const both = [weight === undefined ? old : { ...old, size }, { ...added, size }];
		return { ...node, children: children.toSpliced(index, 1, ...(at.before ? both.toReversed() : both)) };
	}
	const next = children.map((child) => splitAt(child, at, type, added, wrapper));
	return index >= 0 && node.active !== undefined && node.active === at.target.id
		? { ...node, children: next, active: next[index]!.id }
		: { ...node, children: next };
}

/**
 * The panes `one` and `two` in each other's place, as Herdr swaps them: a size stays with its place. A stack goes on to
 * show the same place, where Herdr would show its first pane, because it looks for the one that left.
 */
function swapped(node: Json, one: Json, two: Json): Json {
	if (node === one || node === two) {
		const { size: _size, ...other } = node === one ? two : one;
		return node.size === undefined ? other : { ...other, size: node.size };
	}
	if (isLeaf(node)) return node;
	const before = list(node.children).map(json);
	const children = before.map((child) => swapped(child, one, two));
	const front = node.active === undefined ? -1 : before.findIndex(({ id }) => id === node.active);
	return front < 0 ? { ...node, children } : { ...node, children, active: children[front]!.id };
}

/** `root` without `pane`, which gets another place, and without other panes of its terminal that hold nothing more. */
function withoutPane(root: Json, pane: Json): Json {
	const terminal = terminalOf(pane);
	const goes = (block: Json) => block === pane || (terminalOf(block) === terminal && !holdsMore(block));
	return collapsed(withoutBlocks(root, goes));
}

/**
 * Removes each pane that `goes` as Herdr does: the share of a removed pane goes to the one before
 * it, else to the next, and a stack shows the pane that comes into its place, else the last one.
 */
function withoutBlocks(node: Json, goes: (block: Json) => boolean): Json {
	if (isLeaf(node)) return node;
	const children = list(node.children).map(json);
	const at = children.findIndex((child) => child.type === "block" && goes(child));
	if (at < 0) return { ...node, children: children.map((child) => withoutBlocks(child, goes)) };
	const gone = node.type === "stack" ? undefined : weightOf(children[at]!);
	const heir = Math.max(0, at - 1);
	const left = children.toSpliced(at, 1).map((child, index) => {
		const own = weightOf(child);
		if (index !== heir || gone === undefined || own === undefined) return child;
		return { ...child, size: { weight: own + gone } };
	});
	const next =
		node.type !== "stack" || node.active !== children[at]!.id
			? { ...node, children: left }
			: { ...node, children: left, active: (left[at] ?? left.at(-1))?.id };
	return withoutBlocks(next, goes);
}

/**
 * Whether a part of a tab holds something that would be lost with it: floating blocks, or a member that Herdr does not
 * know here. Herdr drops both with the part and has no rule that keeps them, so such a part stays where it is.
 */
function holdsMore(node: Json): boolean {
	return hasFloating(node) || Object.keys(node).some((name) => name !== "floating" && !NODE_MEMBERS.has(name));
}

/** Whether something floats over a tab or a part of it. The form of the list is not settled: only an empty one is none. */
function hasFloating({ floating }: Json): boolean {
	return floating !== undefined && floating !== null && !(Array.isArray(floating) && floating.length === 0);
}

/**
 * Tidies up as Herdr does: an empty row or column goes, and one with one child gives way to it. So does a
 * stack that was made here. One that holds more stays, also when it is empty.
 */
function collapsed(node: Json): Json {
	if (isLeaf(node)) return node;
	const children = list(node.children).map((child) => collapsed(json(child)));
	if (node.type === "stack") return { ...node, children };
	const kept = children.flatMap((child) => {
		const own = child.type === "stack" && text(child.id).startsWith(OWN_STACK);
		if ((!own && child.type !== "row" && child.type !== "column") || holdsMore(child)) return [child];
		const inner = list(child.children).map(json);
		if (inner.length !== 1) return inner.length === 0 ? [] : [child];
		const { size: _size, ...only } = inner[0]!;
		return [child.size === undefined ? only : { ...only, size: child.size }];
	});
	return { ...node, children: kept };
}

/** A part of a row or column with its share in the units of the whole; parts of the same direction are one line. */
type Sized = { readonly node: Json; readonly share: number };

/**
 * The boundary between two neighbours moved: in the lowest part that has the views `first` and `second` in two of its
 * children, along `direction`, they share their room by `share`. A closed part gives its room to the one before it, as
 * the page shows it, and grows and shrinks with that one. `undefined` when no such part is there.
 */
function resized(
	node: Json,
	change: Extract<Change, { kind: "resize" }>,
	closed: ReadonlySet<string>,
): Json | undefined {
	const { direction, first, second, share } = change;
	const children = list(node.children).map(json);
	const within = children.findIndex(
		(child) => blockOf(child, first) !== undefined && blockOf(child, second) !== undefined,
	);
	if (within >= 0) {
		const next = resized(children[within]!, change, closed);
		// A part of the same direction is one line with its parent on the page, so its own children are looked at first.
		return next === undefined ? undefined : { ...node, children: children.toSpliced(within, 1, next) };
	}
	if (node.type !== direction) return undefined;
	const line = lineOf(node, 1);
	const at = (view: string) => line.findIndex((part) => blockOf(part.node, view) !== undefined);
	const [one, two] = [at(first), at(second)];
	if (one < 0 || two < 0 || one >= two) return undefined;
	const shows = line.map(({ node }) => blocksOf(node).some((block) => !closed.has(terminalOf(block))));
	/** The part that has the room of each part. */
	const holders = line.map((_, index) => {
		const before = shows.lastIndexOf(true, index);
		return before < 0 ? shows.indexOf(true) : before;
	});
	const roomOf = (at: number) =>
		line.reduce((sum, { share }, index) => (holders[index] === at ? sum + share : sum), 0);
	const [oneRoom, twoRoom] = [roomOf(one), roomOf(two)];
	// Another screen closed one of the views since: there is no boundary any more.
	if (oneRoom === 0 || twoRoom === 0) return undefined;
	const part = Math.min(1 - MIN_PART, Math.max(MIN_PART, share)) * (oneRoom + twoRoom);
	const next = new Map(
		line.flatMap(({ node, share }, index) => {
			if (holders[index] === one) return [[node, (share * part) / oneRoom] as const];
			if (holders[index] === two) return [[node, (share * (oneRoom + twoRoom - part)) / twoRoom] as const];
			return [];
		}),
	);
	return withShares(node, 1, next).node;
}

/**
 * Whether the page draws a part: only one with a terminal in it, also a closed one. An empty part stays in the document
 * for what floats over it (`holdsMore`).
 */
function isDrawn(node: Json): boolean {
	return blocksOf(node).some((block) => terminalOf(block) !== "");
}

/** The drawn parts of a row or column, with those of a part of the same direction in its place. */
function lineOf(node: Json, share: number): Sized[] {
	const children = list(node.children).map(json).filter(isDrawn);
	const total = children.reduce((sum, child) => sum + shareOf(child), 0);
	return children.flatMap((child) => {
		const own = (share * shareOf(child)) / total;
		return child.type === node.type ? lineOf(child, own) : [{ node: child, share: own }];
	});
}

/**
 * The row or column with the shares `next` for these parts of its line; every other part keeps its size there. A part that
 * is not drawn has no share, and stays as it is.
 */
function withShares(node: Json, share: number, next: ReadonlyMap<Json, number>): Sized {
	const before = list(node.children).map(json);
	const total = before.filter(isDrawn).reduce((sum, child) => sum + shareOf(child), 0);
	const parts = before.map((child): Sized => {
		if (!isDrawn(child)) return { node: child, share: 0 };
		const own = (share * shareOf(child)) / total;
		return child.type === node.type ? withShares(child, own, next) : { node: child, share: next.get(child) ?? own };
	});
	const children = parts.map((part, index) => {
		const child = before[index]!;
		if (!isDrawn(child)) return child;
		const old = (share * shareOf(child)) / total;
		return part.share === old ? child : { ...part.node, size: { weight: (shareOf(child) * part.share) / old } };
	});
	return { node: { ...node, children }, share: parts.reduce((sum, part) => sum + part.share, 0) };
}

/** The part that the page shows as one view with tabs for `terminal`: the highest stack around its pane, else the pane. */
function frameOf(node: Json, terminal: string): Json | undefined {
	if (node.type === "block") return terminalOf(node) === terminal ? node : undefined;
	if (node.type === "stack") return blockOf(node, terminal) === undefined ? undefined : node;
	for (const child of list(node.children)) {
		const frame = frameOf(json(child), terminal);
		if (frame !== undefined) return frame;
	}
	return undefined;
}

function replaced(node: Json, target: Json, next: Json): Json {
	if (node === target) return next;
	if (isLeaf(node)) return node;
	return { ...node, children: list(node.children).map((child) => replaced(json(child), target, next)) };
}

/** The root of a tab as Herdr has it, a row or a column: another writer's pane or stack goes into one. */
function rowOf({ id, root }: Json): Json {
	const node = json(root);
	if (node.type === "row" || node.type === "column") return node;
	if (node.type !== "block" && node.type !== "stack") return { id, type: "row", children: [] };
	return { id, type: "row", children: [node.id === id ? { ...node, id: `p${freshId()}` } : node] };
}

/** The panes under a node, in their order: terminals, and parts of Herdr's mods. */
function blocksOf(node: Json): readonly Json[] {
	return node.type === "block" ? [node] : list(node.children).flatMap((child) => blocksOf(json(child)));
}

function blockOf(node: Json, terminal: string): Json | undefined {
	return blocksOf(node).find((block) => terminalOf(block) === terminal);
}

/** Whether a part has no parts of Herdr in it. A pane can have `children` too: those are of its mod, and stay as they are. */
function isLeaf(node: Json): boolean {
	return node.type === "block" || node.children === undefined;
}

function terminalOf(block: Json): string {
	return text(json(block.content).terminal);
}

/** The terminals with a pane in a tab. */
function paned(tab: Json): string[] {
	return blocksOf(json(tab.root))
		.map(terminalOf)
		.filter((terminal) => terminal !== "");
}

/** A part of a tab and all parts in it. */
function partsOf(node: Json): readonly Json[] {
	return [node, ...list(node.children).flatMap((child) => partsOf(json(child)))];
}

/** A pane's share of its row or column; `undefined`: it has a size in pixels. */
function weightOf({ size }: Json): number | undefined {
	return size === undefined || size === null ? 1 : number(json(size).weight);
}

/** A share as Herdr counts it when it needs one for each: a size in pixels is one share. */
function shareOf(node: Json): number {
	const weight = weightOf(node);
	return weight !== undefined && weight > 0 ? weight : 1;
}

function freshId(): string {
	return randomUUID().replaceAll("-", "");
}
