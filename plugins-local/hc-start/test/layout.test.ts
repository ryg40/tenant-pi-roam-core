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
		split: withPaneBeside(layout, at, "right", newBlock("p4", "t4")),
		"split down": withPaneBeside(layout, at, "down", newBlock("p4", "t4")),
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
