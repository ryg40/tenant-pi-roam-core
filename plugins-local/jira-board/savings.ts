// The calculation of the report: what the counted steps would have cost over MCP, what they cost here, and the difference.
// All of it is an estimate, from a low to a high end, in USD.

import type { Kind } from "./kinds.ts";
import { MODELS, type Price, SESSION, SIZE, WORK } from "./prices.ts";
import type { Compare, ModelId, MonthRow } from "./savings-own.ts";

/** The time that a report is about. */
export type Period = "month" | "last" | "quarter" | "all";

/** An estimate in USD. */
export type Range = { readonly low: number; readonly high: number };

/** What some steps cost on both ways. */
type Costs = { readonly mcp: Range; readonly rest: Range; readonly saved: Range };

/** The steps of one kind. */
export type Step = { readonly kind: Kind; readonly count: number } & Costs;

/** The report of one time. */
export type Report = {
	/** The kinds that were done, in the order of `WORK`. */
	readonly steps: readonly Step[];
	readonly total: { readonly count: number } & Costs;
	/** Whether an agent did one of them, so that they cost something here too. */
	readonly hasAgents: boolean;
};

/** The first and the last month of `period`, as `2026-12`; `null`: all months. `now`: a day in the present one. */
export function monthsIn(period: Period, now: Date): readonly [string, string] | null {
	const year = now.getFullYear();
	const month = now.getMonth();
	switch (period) {
		case "month":
			return [nameOf(year, month), nameOf(year, month)];
		case "last":
			return [nameOf(year, month - 1), nameOf(year, month - 1)];
		case "quarter": {
			const first = month - (month % 3);
			return [nameOf(year, first), nameOf(year, first + 2)];
		}
		case "all":
			return null;
	}
}

/** The report of `rows`, from the first to the last month of `months`. */
export function reportOf(
	rows: readonly MonthRow[],
	months: readonly [string, string] | null,
	compare: Compare,
	models: Readonly<Record<ModelId, Price>> = MODELS,
): Report {
	const its = rows.filter(({ month }) => months === null || (month >= months[0] && month <= months[1]));
	const steps = (Object.keys(WORK) as Kind[]).flatMap((kind): Step[] => {
		const same = its.filter((row) => row.kind === kind);
		if (same.length === 0) return [];
		return [{ kind, count: countOf(same), ...sumOf(same.map((row) => costsOf(row, compare, models))) }];
	});
	return {
		steps,
		total: { count: countOf(its), ...sumOf(steps) },
		hasAgents: its.some(({ by }) => by === "agent"),
	};
}

function costsOf(
	{ kind, by, count, received }: MonthRow,
	{ model, percent }: Compare,
	models: Readonly<Record<ModelId, Price>>,
): Costs {
	const { calls, written, answer } = WORK[kind];
	const { fresh, again, written: writing } = models[model];
	const usd = (millionths: number) => (millionths / 1_000_000) * (percent / 100);
	const tokens = {
		low: answer === undefined ? received / SIZE.low : count * answer.low,
		high: answer === undefined ? received / SIZE.high : count * answer.high,
	};
	const over = (turns: number, { low, high }: Range): Range => {
		const each = count * (turns * SESSION * again + written * writing);
		return { low: usd(each + low * fresh), high: usd(each + high * fresh) };
	};
	const mcp = over(calls, tokens);
	// No model takes part in a press. An agent needs one call here. Its price is that of the whole answer.
	const rest = by === "page" ? NOTHING : over(1, { low: tokens.high, high: tokens.high });
	return { mcp, rest, saved: { low: mcp.low - rest.low, high: mcp.high - rest.high } };
}

const NOTHING: Range = { low: 0, high: 0 };

const countOf = (rows: readonly { readonly count: number }[]) => rows.reduce((sum, { count }) => sum + count, 0);

const plus = (a: Range, b: Range): Range => ({ low: a.low + b.low, high: a.high + b.high });

const sumOf = (all: readonly Costs[]): Costs =>
	all.reduce(
		(sum, one) => ({
			mcp: plus(sum.mcp, one.mcp),
			rest: plus(sum.rest, one.rest),
			saved: plus(sum.saved, one.saved),
		}),
		{ mcp: NOTHING, rest: NOTHING, saved: NOTHING },
	);

/** The month `month` of `year`, counted from 0; one before January is of the year before. */
function nameOf(year: number, month: number): string {
	const date = new Date(year, month, 1);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
