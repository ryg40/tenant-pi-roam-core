// What a tab shows on the page: the shared layout of hc as a pane tree of Pi Roam's layout plugin, without the closed
// views, with the changes that hc has not answered yet. Pure functions. Which view of a stack is in front, and which one
// is made large, is of the page alone, as each Herdr window has it for itself.

import {
	activatePane,
	applyPaneEdit,
	closePanes,
	groupOf,
	groupsOf,
	keepPanes,
	type PaneEdit,
	type PaneGroup,
	type PaneGroupId,
	type PaneId,
	type PaneNode,
	replacePane,
	zoomPane,
} from "@earendil-works/pi-roam/v1/web/layout";
import type { Box } from "./neighbours.ts";
import type { Change, Tab } from "./own.ts";

/** What a tab shows. `tree` has no panes when all views are closed. */
export type Grid = { readonly tree: PaneNode; readonly closed: ReadonlySet<string> };

/** What the page alone knows: the terminals used last, the newest first, and the view that is made large. */
export type Seen = {
	/** The terminal in use. Its view shows also when it is closed, unless all views of the tab are. */
	readonly address: string;
	readonly recent: readonly string[];
	/** Set while one view fills the tab: the one in use, as in Herdr, where the zoom goes along with the keyboard. */
	readonly zoomed: string | null;
};

/** A pane's id is the address of its terminal. */
export const paneOf = (address: string) => address as PaneId;

/** The terminals of a tab, in Herdr's order. */
export function addressesOf(tab: Tab): string[] {
	return tab.nodes.flatMap(({ kind, address }) => (kind === "pane" ? [address] : []));
}

/** The closed views of a tab, by terminal. */
export function closedOf(tab: Tab): string[] {
	return tab.nodes.flatMap(({ address, closed }) => (closed ? [address] : []));
}

/** What `tab` shows once `changes`, the ones without an answer, are made. */
export function gridOf(tab: Tab, changes: readonly Change[], { address, recent, zoomed }: Seen): Grid {
	const closed = new Set(closedOf(tab));
	for (const change of changes)
		if (change.kind === "close") for (const view of change.views) closed.add(view);
		else if (change.kind === "open") for (const view of change.views) closed.delete(view);
	const all = addressesOf(tab);
	const none = all.every((one) => closed.has(one));
	const open = (one: string) => !closed.has(one) || (one === address && !none);
	const start = keepPanes(treeOf(tab), open);
	if (start === null) return { tree: NOTHING, closed };
	const changed = named(changes.reduce((tree, change) => withChange(tree, change), start));
	const front = groupsOf(changed).reduce((tree, { tabs }) => {
		const newest = tabs.includes(paneOf(address)) ? address : recent.find((one) => tabs.includes(paneOf(one)));
		return newest === undefined ? tree : activatePane(tree, paneOf(newest));
	}, changed);
	// The zoom ends with its view, and when no other one is left.
	const fills = zoomed !== null && groupOf(front, paneOf(zoomed)) !== undefined && groupsOf(front).length > 1;
	return { tree: fills ? zoomPane(front, paneOf(address)) : front, closed };
}

/** Where the views of `tree` are that show when none fills the tab: of a stack the one in front. */
export function boxesOf(tree: PaneNode): Box[] {
	const inside = (node: PaneNode, box: Omit<Box, "address">): Box[] => {
		if (node.kind === "group") {
			const shown = node.active ?? node.tabs[0];
			return shown === undefined ? [] : [{ ...box, address: shown }];
		}
		const isRow = node.direction === "row";
		let at = isRow ? box.x : box.y;
		return node.children.flatMap((child, index) => {
			const size = (isRow ? box.width : box.height) * node.sizes[index]!;
			const part = isRow ? { ...box, x: at, width: size } : { ...box, y: at, height: size };
			at += size;
			return inside(child, part);
		});
	};
	return inside(tree, { x: 0, y: 0, width: 1, height: 1 });
}

/**
 * The views that stay when a page takes the right half: one column, the one with `address`, or without one there the
 * first. Of views side by side one stays, and of views below each other all.
 */
export function columnOf(tree: PaneNode, address: string | undefined): ReadonlySet<string> {
	const inside = (node: PaneNode): readonly PaneId[] => {
		if (node.kind === "group") return node.tabs;
		if (node.direction === "column") return node.children.flatMap(inside);
		const used = address === undefined ? undefined : paneOf(address);
		const has = (child: PaneNode) => used !== undefined && groupOf(child, used) !== undefined;
		return inside(node.children.find(has) ?? node.children[0]!);
	};
	return new Set(inside(tree));
}

/** An edit of the person in `tree` as a change of the shared layout; `undefined`: it changes nothing there. */
export function changeOf(tree: PaneNode, edit: PaneEdit): Change | undefined {
	const tabsOf = (id: PaneGroupId) => groupsOf(tree).find(({ paneGroup }) => paneGroup === id)?.tabs ?? [];
	switch (edit.kind) {
		case "split": {
			const beside = tabsOf(edit.paneGroup).find((pane) => pane !== edit.pane);
			return beside === undefined ? undefined : { kind: "split", view: edit.pane, beside, side: edit.edge };
		}
		case "move": {
			const tabs = tabsOf(edit.paneGroup);
			const onto = tabs.find((pane) => pane !== edit.pane);
			if (onto === undefined) return undefined;
			const at = tabs.indexOf(edit.pane);
			const next = at < 0 ? undefined : (tabs[at + 1] ?? null);
			// Dropped where it is.
			if (edit.before === edit.pane || edit.before === next) return undefined;
			return { kind: "stack", view: edit.pane, onto, before: edit.before };
		}
		case "resize": {
			const [first] = tabsOf(edit.first);
			const [second] = tabsOf(edit.second);
			if (first === undefined || second === undefined) return undefined;
			return { kind: "resize", direction: edit.direction, first, second, share: edit.share };
		}
		case "activate":
		case "keep":
		case "zoom":
			return undefined;
	}
}

/** The view that takes over from `used` when `views` close; `undefined`: none is left. */
export function nextAfter(tree: PaneNode, views: readonly PaneId[], used: string): PaneId | undefined {
	return closePanes(tree, views, paneOf(used)).focus;
}

/** `tree` with a change, as hc makes it; the same tree when a view of it is not there. */
function withChange(tree: PaneNode, change: Change): PaneNode {
	const groupId = (view: string) => groupOf(tree, paneOf(view))?.paneGroup;
	switch (change.kind) {
		case "split": {
			const { view, side: edge } = change;
			const paneGroup = groupId(change.beside);
			if (paneGroup === undefined) return tree;
			return applyPaneEdit(tree, { kind: "split", pane: paneOf(view), paneGroup, edge });
		}
		case "swap": {
			const [one, two] = [paneOf(change.view), paneOf(change.other)];
			if (one === two || groupOf(tree, one) === undefined || groupOf(tree, two) === undefined) return tree;
			return replacePane(replacePane(replacePane(tree, one, NOBODY), two, one), NOBODY, two);
		}
		case "stack": {
			const { view, onto, before } = change;
			const paneGroup = groupId(onto);
			if (paneGroup === undefined) return tree;
			const pane = paneOf(view);
			return applyPaneEdit(tree, { kind: "move", pane, paneGroup, before: before === null ? null : paneOf(before) });
		}
		case "resize": {
			const { direction, share } = change;
			const [first, second] = [groupId(change.first), groupId(change.second)];
			if (first === undefined || second === undefined) return tree;
			return applyPaneEdit(tree, { kind: "resize", direction, first, second, share });
		}
		case "close":
		case "open":
			return tree;
	}
}

/** Holds a place while two views swap: no address of hc is empty. */
const NOBODY = paneOf("");

/** The shared layout as a pane tree. A stack is one group with a tab for each of its terminals. */
function treeOf(tab: Tab): PaneNode {
	const children = Map.groupBy(tab.nodes.keys(), (at) => tab.nodes[at]!.within);
	const under = (at: number): string[] => {
		const node = tab.nodes[at]!;
		return node.kind === "pane" ? [node.address] : (children.get(at) ?? []).flatMap(under);
	};
	/** The terminal that Herdr shows of a part: in a stack the one in front, else the first. */
	const frontOf = (at: number): string => {
		const parts = children.get(at) ?? [];
		const part = parts.find((one) => tab.nodes[one]!.front) ?? parts[0];
		return part === undefined ? tab.nodes[at]!.address : frontOf(part);
	};
	const nodeOf = (at: number): PaneNode => {
		const node = tab.nodes[at]!;
		if (node.kind === "pane" || node.kind === "stack") return groupFor(under(at), frontOf(at));
		const parts = children.get(at) ?? [];
		const total = parts.reduce((sum, part) => sum + tab.nodes[part]!.share, 0);
		return {
			kind: "split",
			direction: node.kind,
			children: parts.map(nodeOf),
			sizes: parts.map((part) => tab.nodes[part]!.share / total),
		};
	};
	return nodeOf(0);
}

function groupFor(addresses: readonly string[], front: string): PaneGroup {
	const tabs = addresses.map(paneOf);
	return { kind: "group", paneGroup: idFor(tabs), tabs, active: paneOf(front), pending: null };
}

/** `node` with the ids of its groups after their panes: a group that a change made keeps its id after the answer. */
function named(node: PaneNode): PaneNode {
	if (node.kind === "split") return { ...node, children: node.children.map(named) };
	return { ...node, paneGroup: idFor(node.tabs) };
}

const idFor = (tabs: readonly PaneId[]) => `of ${tabs[0] ?? ""}` as PaneGroupId;

/** A tree without panes. */
const NOTHING: PaneNode = { kind: "group", paneGroup: idFor([]), tabs: [], active: null, pending: null };
