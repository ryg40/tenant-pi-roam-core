import type { Usage } from "@earendil-works/pi-ai/compat";
import { describe, expect, it } from "vitest";
import { addUsageToTotals, combineUsage, createUsageTotals } from "../src/core/usage-totals.ts";

function usage(total: number, totalFromProvider?: boolean): Usage {
	return {
		input: 1,
		output: 1,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 2,
		cost: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			total,
			...(totalFromProvider === undefined ? {} : { totalFromProvider }),
		},
	};
}

describe("combineUsage", () => {
	it("marks the combined total as provider-reported only when both totals are", () => {
		expect(combineUsage(usage(1, true), usage(2, true)).cost).toMatchObject({ total: 3, totalFromProvider: true });
		expect(combineUsage(usage(1, true), usage(2)).cost.totalFromProvider).toBe(false);
		expect(combineUsage(usage(1), usage(2, true)).cost.totalFromProvider).toBe(false);
		expect(combineUsage(usage(1), usage(2)).cost.totalFromProvider).toBe(false);
	});

	it("sums image output tokens when either side reports them", () => {
		expect(combineUsage({ ...usage(1), imageOutput: 3 }, usage(2)).imageOutput).toBe(3);
		expect(combineUsage({ ...usage(1), imageOutput: 3 }, { ...usage(2), imageOutput: 4 }).imageOutput).toBe(7);
		expect(combineUsage(usage(1), usage(2)).imageOutput).toBeUndefined();
	});
});

describe("a saved usage with other types", () => {
	const saved = {
		input: "5",
		output: 2,
		cacheRead: null,
		cacheWrite: Number.NaN,
		totalTokens: "7",
		reasoning: "1",
		cost: { input: "0.1", output: 0.25, cacheRead: {}, total: "0.125" },
	} as unknown as Usage;

	it("adds only its finite numbers to the totals", () => {
		const totals = createUsageTotals();
		addUsageToTotals(totals, saved);
		addUsageToTotals(totals, usage(1));
		addUsageToTotals(totals, { input: 4 } as Usage);
		expect(totals).toEqual({ input: 5, output: 3, cacheRead: 0, cacheWrite: 0, cost: 1.25 });
	});

	it("has the total 0 when the sum of its costs is no finite number", () => {
		const totals = createUsageTotals();
		addUsageToTotals(totals, { cost: { input: 1e308, output: 1e308 } } as Usage);
		addUsageToTotals(totals, usage(1));
		expect(totals.cost).toBe(1);
	});

	it("adds only its finite numbers to another usage", () => {
		expect(combineUsage(saved, usage(1))).toEqual({
			input: 1,
			output: 3,
			cacheRead: 0,
			cacheWrite: 0,
			reasoning: 0,
			totalTokens: 2,
			cost: { input: 0, output: 0.25, cacheRead: 0, cacheWrite: 0, total: 1.25, totalFromProvider: false },
		});
	});
});
