// A folded run of steps never hides an open question or a step that failed. A step that runs gets no row of its own.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Item, Row } from "../own.ts";
import { entriesOf, workOf } from "../steps.ts";

const row = (n: number, item: Item): Row => ({ key: `1|${n}`, n, at: null, cut: false, item });
const tool = (n: number, status: "running" | "ok" | "error" | "unknown", name = "Bash") =>
	row(n, { kind: "tool", tool: name, header: "", arg: `file ${n}`, status, size: 0 });

it("shows an open question and a failed step of a folded run", () => {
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
	assert.deepEqual(shown([]), [3, "1|2", "1|4", 2]);
	assert.deepEqual(shown([], ["1|5"]), [3, "1|2", "1|4", 2, "1|5"], "one that the person unfolded stays out");
	assert.deepEqual(shown(["1|3"]), [3, "1|1", "1|2", "1|3", "1|4", 2], "an open run shows each step");
	const reads = [tool(1, "ok", "Read"), tool(2, "error", "Read"), tool(3, "unknown", "Read")];
	assert.deepEqual(workOf(reads), [{ action: "read", count: 1 }], "a read that failed or has no result read nothing");
});
