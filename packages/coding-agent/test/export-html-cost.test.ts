import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type ExportStats = {
	tokens: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
	};
	cost: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
		total: number;
	};
};

/** Run the exported page's computeStats on session entries. */
function computeExportStats(entries: unknown[]): ExportStats | undefined {
	const templateJs = readFileSync(new URL("../src/core/export-html/template.js", import.meta.url), "utf-8");
	const functionStart = templateJs.indexOf("function computeStats(entryList)");
	const functionEnd = templateJs.indexOf("const globalStats = computeStats(entries);");
	expect(functionStart).toBeGreaterThanOrEqual(0);
	expect(functionEnd).toBeGreaterThan(functionStart);

	const context: { result?: ExportStats } = {};
	runInNewContext(
		`${templateJs.slice(functionStart, functionEnd)}
		result = computeStats(${JSON.stringify(entries)});`,
		context,
	);
	return context.result;
}

function usage(input: number, output: number, total: number) {
	return {
		input,
		output,
		cacheRead: 0,
		cacheWrite: 0,
		cost: { input: total / 2, output: total / 2, cacheRead: 0, cacheWrite: 0, total },
	};
}

describe("export HTML cost", () => {
	it("uses recorded totals while falling back to component sums for old sessions", () => {
		// Regression test for #9980: provider-reported totals may differ from catalog-estimated components.
		const stats = computeExportStats([
			{
				type: "message",
				message: {
					role: "assistant",
					content: [],
					usage: { cost: { input: 0.1, output: 0.2, cacheRead: 0, cacheWrite: 0, total: 0.9 } },
				},
			},
			{
				type: "message",
				message: {
					role: "assistant",
					content: [],
					usage: { cost: { input: 0.4, output: 0.1, cacheRead: 0, cacheWrite: 0 } },
				},
			},
		]);

		expect(stats?.cost.input).toBeCloseTo(0.5);
		expect(stats?.cost.output).toBeCloseTo(0.3);
		expect(stats?.cost.total).toBeCloseTo(1.4);
	});

	// #12762
	it("counts the usage /session counts besides assistant replies", () => {
		const stats = computeExportStats([
			{ type: "message", message: { role: "assistant", content: [], usage: usage(1000, 100, 0.1) } },
			{ type: "message", message: { role: "toolResult", content: [], usage: usage(300, 30, 0.01) } },
			{ type: "usage", usage: usage(2000, 10, 0.02) },
			{ type: "compaction", usage: usage(4000, 400, 0.05) },
			{ type: "branch_summary", usage: usage(500, 50, 0.004) },
			// Entries written without usage still count as entries.
			{ type: "compaction" },
			{ type: "message", message: { role: "toolResult", content: [] } },
		]);

		expect(stats?.tokens.input).toBe(7800);
		expect(stats?.tokens.output).toBe(590);
		expect(stats?.cost.total).toBeCloseTo(0.184);
	});

	it("counts only finite numbers of a saved usage", () => {
		const stats = computeExportStats([
			{ type: "usage", usage: { input: "5", output: 2, cost: { input: "0.1", output: 0.25, total: "0.9" } } },
			{ type: "usage", usage: { input: 1, output: null, cost: { input: 0.5, total: 0.5 } } },
		]);
		expect(stats?.tokens).toEqual({ input: 1, output: 2, cacheRead: 0, cacheWrite: 0 });
		expect(stats?.cost).toEqual({ input: 0.5, output: 0.25, cacheRead: 0, cacheWrite: 0, total: 0.75 });
	});

	it("has the total 0 when the sum of the costs is no finite number", () => {
		const stats = computeExportStats([
			{ type: "usage", usage: { cost: { input: 1e308, output: 1e308 } } },
			{ type: "usage", usage: usage(1, 1, 0.5) },
		]);
		expect(stats?.cost.total).toBe(0.5);
	});
});
