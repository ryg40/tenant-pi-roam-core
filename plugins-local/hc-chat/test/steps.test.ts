// A folded run of steps never hides what the owner must see: an open question, or a step that failed or still runs.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Item, Row } from "../own.ts";
import { entriesOf } from "../steps.ts";

const row = (n: number, item: Item): Row => ({ key: `1|${n}`, n, at: null, cut: false, item });
const tool = (n: number, status: "running" | "ok" | "error") =>
	row(n, { kind: "tool", tool: "Bash", header: "", arg: "", status, size: 0 });

it("shows an open question, a failed and a running step of a folded run", () => {
	const rows = [
		tool(1, "ok"),
		tool(2, "error"),
		row(3, { kind: "thinking", size: 1 }),
		row(4, { kind: "question", state: "open", questions: [] }),
		tool(5, "ok"),
		tool(6, "running"),
	];
	const shown = (opened: readonly string[], unfolded: readonly string[] = []) =>
		entriesOf(rows, new Set(opened), new Set(unfolded), false).map((entry) =>
			entry.kind === "steps" ? entry.rows.length : entry.row.key,
		);
	assert.deepEqual(shown([]), [3, "1|2", "1|4", 2, "1|6"]);
	assert.deepEqual(shown([], ["1|5"]), [3, "1|2", "1|4", 2, "1|5", "1|6"], "one that the person unfolded stays out");
	assert.deepEqual(shown(["1|3"]), [3, "1|1", "1|2", "1|3", "1|4", 2, "1|6"], "an open run shows each step");
});
