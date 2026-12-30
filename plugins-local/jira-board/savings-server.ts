// Serves the page "Savings", for owners only: the days of the record as months, and the two choices of the owners.

import { type FacetHost, int, method, type PiRoamPrincipal, query, str } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { type DayRow, InteractionStore, ROWS_MAX } from "./interaction-store.ts";
import { jiraBoardPlugin } from "./plugin.ts";
import { Compare, type ModelId, type MonthRow, Savings } from "./savings-own.ts";

/** One row, once somebody chose something. */
const Choice = jiraBoardPlugin.table("savings-choice", {
	version: 1,
	columns: { name: str(), model: str<ModelId>(), percent: int() },
	key: ["name"],
	indexes: {},
});

/** The choices for the report, once per server. */
const ChoiceStore = jiraBoardPlugin.local("savings-choice-store", {
	version: 1,
	params: {},
	members: { compare: Compare, choose: method(Compare) },
});

/** What the report compares with before anybody chose. */
const FIRST: Compare = { model: "claude-sonnet-5-6", percent: 100 };

/** Serves `Savings` on `host`. */
export function serveSavings(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ChoiceStore, (_params, self) => {
		const table = self.table(Choice);
		const rows = self.query(
			table,
			query(Choice).orderBy((row) => row.name),
			1,
		);
		return {
			compare: self.derive(
				[rows],
				([[row]]): Compare => (row === undefined ? FIRST : { model: row.model, percent: row.percent }),
			),
			choose: ({ model, percent }, ctx) =>
				self.tx(async (tx) => {
					tx.put(table, { name: "", model, percent });
					return null;
				}, ctx),
		};
	});

	host.serve(
		Savings,
		(_params, _principal, _admitted, self) => {
			const store = self.get(InteractionStore, {});
			const choice = self.get(ChoiceStore, {});
			const days = self.liveQuery(store.rows.all, {}, { first: ROWS_MAX });
			return {
				months: self.derive([days], ([{ rows }]) => monthsOf(rows)),
				began: store.began,
				compare: choice.compare,
				choose: (compare, ctx) => choice.choose(compare, ctx),
			};
		},
		{ admit: admitOwner },
	);
}

/** The days, in their order, added up to months. */
function monthsOf(days: readonly DayRow[]): MonthRow[] {
	const months = new Map<string, MonthRow>();
	for (const { day, kind, by, count, received } of days) {
		const month = day.slice(0, "2026-12".length);
		const key = `${month} ${kind} ${by}`;
		const sum = months.get(key);
		months.set(key, {
			...{ month, kind, by },
			count: count + (sum?.count ?? 0),
			received: received + (sum?.received ?? 0),
		});
	}
	return [...months.values()];
}
