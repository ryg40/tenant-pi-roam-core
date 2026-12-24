import type { Usage } from "@earendil-works/pi-ai/compat";
import type { SessionEntry } from "./session-manager.ts";

export interface UsageTotals {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	cost: number;
}

export function createUsageTotals(): UsageTotals {
	return {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		cost: 0,
	};
}

/** A number of a session file: 0 when the file has another type there, or no finite number. */
export function savedNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** The counts and costs of a saved usage, each a finite number. Without a saved total, the total is the sum of the costs. */
export function savedUsage(usage: Usage | undefined) {
	const saved: Partial<Usage["cost"]> | undefined = usage?.cost;
	const cost = {
		input: savedNumber(saved?.input),
		output: savedNumber(saved?.output),
		cacheRead: savedNumber(saved?.cacheRead),
		cacheWrite: savedNumber(saved?.cacheWrite),
	};
	const total = saved?.total;
	return {
		input: savedNumber(usage?.input),
		output: savedNumber(usage?.output),
		cacheRead: savedNumber(usage?.cacheRead),
		cacheWrite: savedNumber(usage?.cacheWrite),
		totalTokens: savedNumber(usage?.totalTokens),
		cost: {
			...cost,
			total:
				typeof total === "number" && Number.isFinite(total)
					? total
					: savedNumber(cost.input + cost.output + cost.cacheRead + cost.cacheWrite),
		},
	};
}

export function addUsageToTotals(totals: UsageTotals, usage: Usage): void {
	const saved = savedUsage(usage);
	totals.input += saved.input;
	totals.output += saved.output;
	totals.cacheRead += saved.cacheRead;
	totals.cacheWrite += saved.cacheWrite;
	totals.cost += saved.cost.total;
}

/** Sum of two usages, keeping the optional token splits when either side reports them. */
export function combineUsage(first: Usage, second: Usage): Usage {
	const a = savedUsage(first);
	const b = savedUsage(second);
	return {
		input: a.input + b.input,
		output: a.output + b.output,
		cacheRead: a.cacheRead + b.cacheRead,
		cacheWrite: a.cacheWrite + b.cacheWrite,
		...(first.cacheWrite1h !== undefined || second.cacheWrite1h !== undefined
			? { cacheWrite1h: savedNumber(first.cacheWrite1h) + savedNumber(second.cacheWrite1h) }
			: {}),
		...(first.reasoning !== undefined || second.reasoning !== undefined
			? { reasoning: savedNumber(first.reasoning) + savedNumber(second.reasoning) }
			: {}),
		...(first.imageOutput !== undefined || second.imageOutput !== undefined
			? { imageOutput: savedNumber(first.imageOutput) + savedNumber(second.imageOutput) }
			: {}),
		totalTokens: a.totalTokens + b.totalTokens,
		cost: {
			input: a.cost.input + b.cost.input,
			output: a.cost.output + b.cost.output,
			cacheRead: a.cost.cacheRead + b.cost.cacheRead,
			cacheWrite: a.cost.cacheWrite + b.cost.cacheWrite,
			total: a.cost.total + b.cost.total,
			// A sum is provider-reported only when every part is.
			totalFromProvider: first.cost?.totalFromProvider === true && second.cost?.totalFromProvider === true,
		},
	};
}

export interface UsageCostBreakdownEntry {
	key: string;
	cost: number;
	tokens: number;
}

/** Group model-attributed usage by model and all other usage into a separate bucket. */
export function getUsageCostBreakdown(entries: SessionEntry[]): UsageCostBreakdownEntry[] {
	const totalsByKey = new Map<string, UsageTotals>();

	for (const entry of entries) {
		let key: string | undefined;
		let usage: Usage | undefined;
		if (entry.type === "message" && entry.message.role === "assistant") {
			key = `${entry.message.provider}/${entry.message.responseModel ?? entry.message.model}`;
			usage = entry.message.usage;
		} else if (entry.type === "usage") {
			key = `${entry.provider}/${entry.model}`;
			usage = entry.usage;
		} else if (entry.type === "message" && entry.message.role === "toolResult" && entry.message.usage) {
			key = "Tools/summaries";
			usage = entry.message.usage;
		} else if ((entry.type === "branch_summary" || entry.type === "compaction") && entry.usage) {
			key = "Tools/summaries";
			usage = entry.usage;
		}
		if (!key || !usage) continue;

		let totals = totalsByKey.get(key);
		if (!totals) {
			totals = createUsageTotals();
			totalsByKey.set(key, totals);
		}
		addUsageToTotals(totals, usage);
	}

	return Array.from(totalsByKey, ([key, totals]) => ({
		key,
		cost: totals.cost,
		tokens: totals.input + totals.output + totals.cacheRead + totals.cacheWrite,
	}))
		.filter((entry) => entry.cost > 0 || entry.tokens > 0)
		.sort((a, b) => b.cost - a.cost);
}
