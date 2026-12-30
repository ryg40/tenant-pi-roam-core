// The record of what people and agents did in Jira: one row for each day, kind and side. No row says who did it, which
// ticket it was or what stood in it.

import {
	type FacetHost,
	int,
	lt,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { By, Kind } from "./kinds.ts";
import { jiraBoardPlugin } from "./plugin.ts";

/** How many days a row stays: a year, and a month to look back at it. */
const KEPT_DAYS = 400;

const counts = {
	count: int(),
	/** Those that the interactions needed, without what is kept for later. */
	requests: int(),
	/** The bytes of the bodies of these requests, and of the answers of Jira to them. */
	sent: int(),
	received: int(),
};

const Interactions = jiraBoardPlugin.table("interactions", {
	version: 1,
	columns: {
		/** As `2026-12-30`, by the clock of the server. */
		day: str(),
		kind: str<Kind>(),
		by: str<By>(),
		...counts,
	},
	key: ["day", "kind", "by"],
	indexes: {},
});

/** One row, with its day. */
export const DayRow = obj({ day: str(), kind: Kind, by: By, count: int(), received: int() });

/** One row, with its day. */
export type DayRow = Static<typeof DayRow>;

/** The most rows that there can be: each kind on both sides on each day that is kept, and today. */
export const ROWS_MAX = (KEPT_DAYS + 1) * 22;

/** When the count began: one row. */
const Counting = jiraBoardPlugin.table("counting", {
	version: 1,
	columns: { name: str(), began: str() },
	key: ["name"],
	indexes: {},
});

const COUNT = { name: "interactions" };

/** The record, once per server. */
export const InteractionStore = jiraBoardPlugin.local("interaction-store", {
	version: 1,
	params: {},
	members: {
		/** The day on which the count began; `null`: this Pi used no real Jira yet. */
		began: nullable(str()),
		rows: queries(DayRow, { all: obj({}) }),
		/** Adds one interaction to the row of today. */
		add: method(obj({ kind: Kind, by: By, requests: int(), sent: int(), received: int() })),
		/** Notes that the count runs from today on, unless it began before. */
		begin: method(),
	},
});

/** Serves `InteractionStore` on `host`. */
export function serveInteractionStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(InteractionStore, (_params, self) => {
		const table = self.table(Interactions);
		const counting = self.table(Counting);
		const began = self.query(
			counting,
			query(Counting).orderBy((row) => row.name),
			1,
		);
		return {
			began: self.derive([began], ([[first]]) => first?.began ?? null),
			rows: self.queries(
				table,
				{
					map: ({ day, kind, by, count, received }) => ({ day, kind, by, count, received }),
					reads: ["day", "kind", "by", "count", "received"],
				},
				// The order of the key.
				{ all: (_all: Record<never, never>) => query(Interactions).orderBy((row) => row.day) },
			),
			add: ({ kind, by, requests, sent, received }, ctx) =>
				self.tx(async (tx) => {
					const key = { day: dayOf(new Date()), kind, by };
					const now = await tx.get(table, key);
					tx.put(table, {
						...key,
						count: (now?.count ?? 0) + 1,
						requests: (now?.requests ?? 0) + requests,
						sent: (now?.sent ?? 0) + sent,
						received: (now?.received ?? 0) + received,
					});
					// A new day begins with a new row.
					if (now === undefined) tx.deleteWhere(table, (row) => lt(row.day, oldestDay()));
					return null;
				}, ctx),
			begin: (ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(counting, COUNT)) === undefined)
						tx.put(counting, { ...COUNT, began: dayOf(new Date()) });
					return null;
				}, ctx),
		};
	});
}

/** The day of `date` by the clock of the server, as `2026-12-30`. */
export function dayOf(date: Date): string {
	const two = (part: number) => String(part).padStart(2, "0");
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function oldestDay(): string {
	const date = new Date();
	date.setDate(date.getDate() - KEPT_DAYS);
	return dayOf(date);
}
