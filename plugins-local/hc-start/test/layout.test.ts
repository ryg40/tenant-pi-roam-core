// The changes of Herdr's shared layout.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Json, json, list } from "../core.ts";
import { newBlock, panesOf, withName, withoutPane, withPaneBeside, withTabAfter } from "../layout.ts";

it("leaves a pane with parts of a newer Herdr as it is, whatever changes around it", () => {
	const inside = [
		{ feature: "new" },
		{ type: "row", children: [] },
		{ id: "p1", type: "row", children: [{ id: "x" }] },
	];
	const newer = { id: "p2", type: "block", content: { terminal: "t2" }, children: inside };
	const pane = (id: string, terminal: string) => ({ id, type: "block", content: { terminal } });
	const root = { id: "r", type: "row", children: [pane("p1", "t1"), newer, pane("p3", "t3")] };
	const layout = { version: 1, value: { spaces: [{ id: "s", tabs: [{ id: "tb", name: "", root }] }] } };
	const at = panesOf(layout).get("t1")!;
	const added = { id: "tb2", pane: "p4", terminal: "t4" };
	const changed: Readonly<Record<string, Json | undefined>> = {
		split: withPaneBeside(layout, at, "right", newBlock("p4", "t4"), new Set(["t1", "t2", "t3"])),
		"split down": withPaneBeside(layout, at, "down", newBlock("p4", "t4"), new Set(["t1", "t2", "t3"])),
		rename: withName(layout, at, "mine"),
		"move or close": withoutPane(layout, at),
		"new tab": withTabAfter(layout, "tb", added),
	};
	for (const [what, value] of Object.entries(changed)) {
		const [space] = list(value?.spaces).map(json);
		const [tab] = list(space?.tabs).map(json);
		const block = list(json(tab?.root).children)
			.map(json)
			.find(({ id }) => id === "p2");
		// Its share can change, not what is in it.
		assert.deepEqual(block?.children, inside, what);
	}
});

it("a split gives the two views equal parts of the room, also beside a closed view, an ended one, for a size in pixels and for tabs", () => {
	const pane = (terminal: string, size?: object) => ({
		id: `p-${terminal}`,
		type: "block",
		content: { terminal },
		...(size && { size }),
	});
	/** The part of the width that each view has on the page after a split of `t1`; a view with tabs by the one in front. */
	const widthsOf = (children: readonly object[], closed: readonly string[]) => {
		const root = { id: "r", type: "row", children };
		const value = { spaces: [{ id: "s", tabs: [{ id: "tb", root, "roam.closed": closed }] }] };
		const layout = { version: 1, value };
		const live = ["t1", "t3"];
		const next = withPaneBeside(layout, panesOf(layout).get("t1")!, "right", newBlock("p-t2", "t2"), new Set(live));
		const open = new Set(["t2", ...live].filter((terminal) => !closed.includes(terminal)));
		const shows = (node: Json): boolean =>
			node.type === "block"
				? open.has(String(json(node.content).terminal))
				: list(node.children).map(json).some(shows);
		const widthsIn = (node: Json, width: number): Record<string, number> => {
			if (node.type === "block") return { [String(node.id)]: width };
			if (node.type === "stack") return { [`${node.active} of ${list(node.children).length}`]: width };
			const rooms: { readonly child: Json; share: number }[] = [];
			for (const child of list(node.children).map(json)) {
				const share = Number(json(child.size).weight ?? 1);
				const before = rooms.at(-1);
				// The page gives the room of a view that does not show to the part before it.
				if (shows(child) || before === undefined) rooms.push({ child, share });
				else before.share += share;
			}
			const total = rooms.reduce((sum, { share }) => sum + share, 0);
			return Object.assign({}, ...rooms.map(({ child, share }) => widthsIn(child, (width * share) / total)));
		};
		return widthsIn(json(json(list(json(list(next.spaces)[0]).tabs)[0]).root), 1);
	};
	const halves = { "p-t1": 0.5, "p-t2": 0.5 };
	assert.deepEqual(widthsOf([pane("t1"), pane("t3")], ["t3"]), halves);
	assert.deepEqual(widthsOf([pane("t1"), pane("t9")], []), halves);
	const beside = { "p-t1": 0.25, "p-t2": 0.25, "p-t3": 0.5 };
	assert.deepEqual(widthsOf([pane("t1", { px: 300 }), pane("t3")], []), beside);
	assert.deepEqual(widthsOf([pane("t1"), pane("t3")], []), beside);
	const stack = { id: "k", type: "stack", active: "p-t3", children: [pane("t1"), pane("t3")] };
	assert.deepEqual(widthsOf([stack], []), { "p-t3 of 2": 0.5, "p-t2": 0.5 });
});
