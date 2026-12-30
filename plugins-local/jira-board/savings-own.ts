// What the page "Savings" gets of the server: the counts of each month, and the two choices for the calculation.

import { arr, int, method, nullable, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { By, Kind } from "./kinds.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** What was done of one kind on one side in one month, as `2026-12`. `received`: the bytes of all the answers. */
export const MonthRow = obj({ month: str(), kind: Kind, by: By, count: int(), received: int() });

/** What was done of one kind on one side in one month. */
export type MonthRow = Static<typeof MonthRow>;

/** A model that the report can compare with: the names of `MODELS` in `prices.ts`. */
export const ModelId = oneOf("claude-sonnet-5-6", "claude-haiku-5-5", "claude-opus-5-6");

/** A model that the report can compare with. */
export type ModelId = Static<typeof ModelId>;

/** What the owners compare with. `percent`: what they pay of the list price. */
export const Compare = obj({ model: ModelId, percent: int({ min: 1, max: 100 }) });

/** What the owners compare with. */
export type Compare = Static<typeof Compare>;

/** The counts behind the report, for owners only. */
export const Savings = jiraBoardPlugin.remote("savings", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** By month, the first one first. */
		months: arr(MonthRow),
		/** The day on which the count began, as `2026-12-30`; `null`: this Pi used no real Jira yet. */
		began: nullable(str()),
		compare: Compare,
	},
	methods: { choose: method(Compare) },
});
