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

/** Whether the page shows a view of anything in a part of a tab: a terminal that runs and whose view is not closed. */
type Shows = (node: Json) => boolean;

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
 * The document with a pane for each of `terminals` that has none, in the order given, where its labels put it, with
 * the ids of a Herdr window and by its rules, except that it splits as `splitAt` says, a view with tabs as a whole, and
 * takes a view that does not show only when a label names it or no other is there. `live`: the terminals of the machine
 * that run.
 */
export function withPlaced(value: Json, terminals: readonly Placed[], live: ReadonlySet<string>): Json {
	const there = placesIn(value);
	return terminals
		.filter(({ terminal }) => !there.has(terminal))
		.reduce((layout, terminal) => placed(layout, terminal, live), value);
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

/**
 * The document with `change` made in the tab `id`; `undefined` when a view that it names is not in that tab. `live`: the
 * terminals of the machine that run.
 */
export function withChange(value: Json, id: string, change: Change, live: ReadonlySet<string>): Json | undefined {
	const spaces = list(value.spaces);
	for (const [at, one] of spaces.entries()) {
		const space = json(one);
		const tabs = list(space.tabs);
		for (const [index, each] of tabs.entries()) {
			const tab = json(each);
			if (tab.id !== id) continue;
			const next = changed({ ...tab, root: rowOf(tab) }, change, live);
			// An id that comes twice counts where it is first with these views, as on the page.
			if (next !== undefined)
				return { ...value, spaces: spaces.with(at, { ...space, tabs: tabs.with(index, next) }) };
		}
	}
	return undefined;
}

/**
 * The document with the space `space` before `before`, or at the end of `spaces` when `before` is `null`. `undefined`
 * when `space`, or a named `before`, is not in `spaces`; the same document when it is at that place already.
 */
export function withSpaceMoved(value: Json, space: string, before: string | null): Json | undefined {
	const spaces = list(value.spaces);
	const from = spaces.findIndex((one) => text(json(one).id) === space);
	if (from < 0) return undefined;
	if (before === space) return value;
	const target = before === null ? spaces.length : spaces.findIndex((one) => text(json(one).id) === before);
	if (target < 0) return undefined;
	if (target === from + 1) return value;
	const item = spaces[from]!;
	const without = spaces.toSpliced(from, 1);
	const to = target > from ? target - 1 : target;
	return { ...value, spaces: without.toSpliced(to, 0, item) };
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

function changed(tab: Json, change: Change, live: ReadonlySet<string>): Json | undefined {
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
			const next = resized(root, change, showsIn(tab, live));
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
			return { ...tab, root: splitAt(rest, at, type, added, `s${freshId()}`, showsIn(tab, live)) };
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
function placed(value: Json, { terminal, parent, folder, labels }: Placed, live: ReadonlySet<string>): Json {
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
	const shows = showsIn(tab, live);
	const to = targetIn(root, labels.split, parent, shows);
	const next = {
		...tab,
		root:
			to === undefined
				? { ...root, children: [...list(root.children), pane] }
				: splitAt(root, { target: to.target, before: false }, to.type, pane, idFor("s"), shows),
	};
	return {
		...value,
		spaces: spaces.map((space) => (space === holder ? { ...space, tabs: tabs.toSpliced(at, 1, next) } : space)),
	};
}

/**
 * The view that a new pane splits, and the side: right of the last view when no label says more. A view that the page does
 * not show is split only when a label names it or the tab has no other one.
 */
function targetIn(
	root: Json,
	split: string,
	parent: string | undefined,
	shows: Shows,
): { readonly target: Json; readonly type: "row" | "column" } | undefined {
	const frames = framesOf(root);
	const last = frames.findLast(shows) ?? frames.at(-1);
	if (last === undefined) return undefined;
	switch (split) {
		case "right":
		case "down": {
			const beside = parent === undefined ? undefined : frameOf(root, parent);
			return { target: beside ?? last, type: split === "right" ? "row" : "column" };
		}
		case "auto":
			return roomiest(root, shows) ?? { target: last, type: "row" };
		default:
			return { target: last, type: "row" };
	}
}

/** The visible view with the largest area, the first of equals, and the side that keeps it readable. */
function roomiest(root: Json, shows: Shows): { readonly target: Json; readonly type: "row" | "column" } | undefined {
	let best: { readonly target: Json | undefined; readonly width: number; readonly height: number } = {
		target: undefined,
		width: 0,
		height: 0,
	};
	const visit = (node: Json, width: number, height: number): void => {
		if (framesOf(node)[0] === node) {
			if (width * height > best.width * best.height * 1.0001) best = { target: node, width, height };
			return;
		}
		const shown = list(node.children)
			.map(json)
			.filter((child) => child.hidden !== true && (shows(child) || !isDrawn(child)));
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
 * itself, because an id can be missing or doubled, and no part of a stack (`framesOf`).
 *
 * The two get such a part also in a parent of the same direction when half of a share is not half of the room: beside
 * parts that do not show, whose room goes to the view next to them, and for a size in pixels.
 */
function splitAt(
	node: Json,
	at: { readonly target: Json; readonly before: boolean },
	type: "row" | "column",
	added: Json,
	wrapper: string,
	shows: Shows,
): Json {
	if (node === at.target) {
		const { size, ...old } = node;
		const children = at.before ? [added, old] : [old, added];
		return { id: wrapper, type, children, ...(size === undefined ? {} : { size }) };
	}
	if (isLeaf(node)) return node;
	const children = list(node.children).map(json);
	const index = children.indexOf(at.target);
	if (index >= 0 && node.type === type && !hasMoreRoom(children, index, shows)) {
		const old = children[index]!;
		const size = { weight: shareOf(old) / 2 };
		const both = [
			{ ...old, size },
			{ ...added, size },
		];
		return { ...node, children: children.toSpliced(index, 1, ...(at.before ? both.toReversed() : both)) };
	}
	return { ...node, children: children.map((child) => splitAt(child, at, type, added, wrapper, shows)) };
}

/** Whether the part `index` of a row or column can have another room on the page than its own share. */
function hasMoreRoom(children: readonly Json[], index: number, shows: Shows): boolean {
	const next = children[index + 1];
	return (
		weightOf(children[index]!) === undefined ||
		(next !== undefined && !shows(next)) ||
		(index > 0 && !children.slice(0, index).some(shows))
	);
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

/** A part of a row or column with its room on the page, in the units of the whole. */
type Roomed = { readonly node: Json; readonly room: number };

/**
 * The boundary between two neighbours moved: in the lowest part that has the views `first` and `second` in two of its
 * children, along `direction`, they share their room by `share`. `undefined` when no such part is there.
 */
function resized(node: Json, change: Extract<Change, { kind: "resize" }>, shows: Shows): Json | undefined {
	const { direction, first, second, share } = change;
	const children = list(node.children).map(json);
	const within = children.findIndex(
		(child) => blockOf(child, first) !== undefined && blockOf(child, second) !== undefined,
	);
	if (within >= 0) {
		const next = resized(children[within]!, change, shows);
		// A part of the same direction is one line with its parent on the page, so its own children are looked at first.
		return next === undefined ? undefined : { ...node, children: children.toSpliced(within, 1, next) };
	}
	if (node.type !== direction) return undefined;
	const line = lineOf(node, 1, shows);
	const at = (view: string) => line.findIndex((part) => blockOf(part.node, view) !== undefined);
	const [one, two] = [at(first), at(second)];
	// Another screen closed one of the views since, or put them in another order: there is no such boundary any more.
	if (one < 0 || two < 0 || one >= two) return undefined;
	const both = line[one]!.room + line[two]!.room;
	const part = Math.min(1 - MIN_PART, Math.max(MIN_PART, share)) * both;
	return withRooms(
		{ node, room: 1 },
		new Map([
			[line[one]!.node, part],
			[line[two]!.node, both - part],
		]),
		shows,
	).node;
}

/**
 * Whether the page draws a part: only one with a terminal in it, also a closed one. An empty part stays in the document
 * for what floats over it (`holdsMore`).
 */
function isDrawn(node: Json): boolean {
	return blocksOf(node).some((block) => terminalOf(block) !== "");
}

/** What shows of a tab, while the terminals `live` run. */
function showsIn(tab: Json, live: ReadonlySet<string>): Shows {
	const closed = closedIn(tab);
	return (node) => blocksOf(node).some((block) => live.has(terminalOf(block)) && !closed.has(terminalOf(block)));
}

/**
 * For each child of a row or column the one that has its room on the page: itself when it shows, else the one before it
 * that shows, else the next one. `undefined`: it is not drawn and has no room.
 */
function holdersOf(children: readonly Json[], shows: Shows): readonly (Json | undefined)[] {
	const first = children.find(shows);
	return children.map((child, index) =>
		isDrawn(child) ? (children.slice(0, index + 1).findLast(shows) ?? first) : undefined,
	);
}

/** The children of a row or column that show, each with its room. */
function roomsIn({ node, room }: Roomed, shows: Shows): readonly Roomed[] {
	const children = list(node.children).map(json);
	const holders = holdersOf(children, shows);
	const sharesOf = (parts: readonly Json[]) => parts.reduce((sum, part) => sum + shareOf(part), 0);
	const total = sharesOf(children.filter((_, index) => holders[index] !== undefined));
	return children.filter(shows).map((child) => {
		const held = children.filter((_, index) => holders[index] === child);
		return { node: child, room: (room * sharesOf(held)) / total };
	});
}

/** The parts of a row or column that show, with those of a part of the same direction in its place. */
function lineOf(node: Json, room: number, shows: Shows): readonly Roomed[] {
	return roomsIn({ node, room }, shows).flatMap((part) =>
		part.node.type === node.type ? lineOf(part.node, part.room, shows) : [part],
	);
}

/**
 * The row or column with the rooms `next` for these parts of its line; every other part keeps its room. A part that does
 * not show grows and shrinks with the one that has its room.
 */
function withRooms(whole: Roomed, next: ReadonlyMap<Json, number>, shows: Shows): Roomed {
	const { node } = whole;
	const children = list(node.children).map(json);
	const holders = holdersOf(children, shows);
	const parts = new Map(
		roomsIn(whole, shows).map((part) => {
			const { node: child, room } = part;
			const now =
				child.type === node.type ? withRooms(part, next, shows) : { node: child, room: next.get(child) ?? room };
			return [child, { ...now, by: now.room / room }] as const;
		}),
	);
	const sized = children.map((child, index) => {
		const holder = holders[index];
		const part = holder === undefined ? undefined : parts.get(holder);
		if (part === undefined) return child;
		const now = child === holder ? part.node : child;
		return part.by === 1 ? now : { ...now, size: { weight: shareOf(child) * part.by } };
	});
	// The same object when nothing in it changed, so its room is the same number too.
	if (sized.every((child, index) => child === children[index])) return whole;
	return { node: { ...node, children: sized }, room: [...parts.values()].reduce((sum, { room }) => sum + room, 0) };
}

/** The parts that the page shows as one view each, in their order: the highest stacks with a pane, and the other panes. */
function framesOf(node: Json): readonly Json[] {
	if (node.type === "block") return [node];
	if (node.type === "stack") return blocksOf(node).length === 0 ? [] : [node];
	return list(node.children).flatMap((child) => framesOf(json(child)));
}

/** The one of these parts that has the pane of `terminal`. */
function frameOf(root: Json, terminal: string): Json | undefined {
	return framesOf(root).find((frame) => blockOf(frame, terminal) !== undefined);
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
