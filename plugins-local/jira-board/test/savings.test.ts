// The sums of the savings report, against numbers that were added up by hand.

import assert from "node:assert/strict";
import { it } from "node:test";
import { reportOf } from "../savings.ts";
import type { MonthRow } from "../savings-own.ts";

/** Prices of this test. */
const PRICE = { name: "Test", fresh: 2, again: 0.1, written: 10 };
const PRICES = { "claude-sonnet-5-6": PRICE, "claude-haiku-5-5": PRICE, "claude-opus-5-6": PRICE };

it("the report adds up two kinds of steps, one of them by an agent, at 80 percent of the list price", () => {
	const month = "2026-12";
	const rows: MonthRow[] = [
		// Over MCP each: 60,000 tokens read again and 200 written, 0.008 USD; and 10,000 to 30,000 new ones for all three.
		{ month, kind: "board", by: "page", count: 3, received: 120_000 },
		// The same calls, and 3,000 to 9,000 new tokens. Here each needs one call, 0.005 USD, and all 9,000 tokens.
		{ month, kind: "ticket", by: "agent", count: 2, received: 36_000 },
		// Another month.
		{ month: "2026-11", kind: "move", by: "page", count: 9, received: 9_000 },
	];
	const compare = { model: "claude-sonnet-5-6", percent: 80 } as const;
	const { steps, total, hasAgents } = reportOf(rows, [month, month], compare, PRICES);
	const rounded = ({ low, high }: { readonly low: number; readonly high: number }) => [
		low.toFixed(4),
		high.toFixed(4),
	];
	const shown = [...steps, { kind: "all", ...total }].map(({ kind, count, mcp, rest, saved }) => [
		kind,
		count,
		...[mcp, rest, saved].map(rounded),
	]);
	assert.deepEqual(shown, [
		["board", 3, ["0.0352", "0.0672"], ["0.0000", "0.0000"], ["0.0352", "0.0672"]],
		["ticket", 2, ["0.0176", "0.0272"], ["0.0224", "0.0224"], ["-0.0048", "0.0048"]],
		["all", 5, ["0.0528", "0.0944"], ["0.0224", "0.0224"], ["0.0304", "0.0720"]],
	]);
	assert.equal(hasAgents, true);
});
