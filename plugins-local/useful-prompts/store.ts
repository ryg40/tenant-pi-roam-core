// What the plugin keeps for each person: a row for each rated entry, and the model that they chose for "Find prompts". It
// checks no caller: `server.ts` and `find-server.ts` admit them.

import {
	arr,
	eq,
	type FacetHost,
	inArray,
	json,
	method,
	nullable,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { EntryName, Rating, Stars } from "./own.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

const Of = obj({ person: PersonId });

/** The store, once per server. */
export const Store = usefulPromptsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		ratings: queries(Rating, { of: Of }),
		rate: method(obj({ person: PersonId, rating: Rating })),
		unrate: method(obj({ person: PersonId, name: EntryName })),
		ratingsOf: method(Of, arr(Rating)),
		choices: queries(obj({ choice: ModelChoice }), { of: Of }),
		choiceOf: method(Of, nullable(ModelChoice)),
		/** `null`: the person takes the usual model again. */
		choose: method(obj({ person: PersonId, choice: nullable(ModelChoice) })),
		/** Removes the rows of persons who are gone from this Pi. */
		forget: method(obj({ persons: arr(PersonId) })),
	},
});

const Rows = usefulPromptsPlugin.table("ratings", {
	version: 1,
	columns: { person: PersonId, name: str(), stars: json(Stars, { version: 1 }) },
	key: ["person", "name"],
});

const Models = usefulPromptsPlugin.table("models", {
	version: 1,
	columns: { person: PersonId, choice: json(obj({ provider: str(), model: str(), thinking: str() }), { version: 1 }) },
	key: ["person"],
	indexes: {},
});

/** Serves `Store` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Rows);
		const models = self.table(Models);
		const ratingsOf = ({ person }: { readonly person: PersonId }) =>
			query(Rows)
				.where((row) => eq(row.person, person))
				.orderBy((row) => row.name);
		return {
			ratings: self.queries(
				rows,
				{ map: ({ name, stars }) => ({ name, stars }), reads: ["name", "stars"] },
				// The key.
				{ of: ratingsOf },
			),
			rate: ({ person, rating }, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { person, ...rating });
					return null;
				}, ctx),
			unrate: ({ person, name }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, { person, name });
					return null;
				}, ctx),
			ratingsOf: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const all: Rating[] = [];
					for await (const { name, stars } of tx.rows(rows, ratingsOf({ person }))) all.push({ name, stars });
					return all;
				}, ctx),
			choices: self.queries(
				models,
				// Only `choose` writes the column.
				{ map: ({ choice }) => ({ choice: choice as ModelChoice }), reads: ["choice"] },
				{ of: ({ person }: { readonly person: PersonId }) => query(Models).where((row) => eq(row.person, person)) },
			),
			choiceOf: ({ person }, ctx) =>
				self.tx(async (tx) => ((await tx.get(models, { person }))?.choice as ModelChoice | undefined) ?? null, ctx),
			choose: ({ person, choice }, ctx) =>
				self.tx(async (tx) => {
					if (choice === null) tx.delete(models, { person });
					else tx.put(models, { person, choice });
					return null;
				}, ctx),
			forget: ({ persons }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(rows, (row) => inArray(row.person, persons));
					tx.deleteWhere(models, (row) => inArray(row.person, persons));
					return null;
				}, ctx),
		};
	});
}
