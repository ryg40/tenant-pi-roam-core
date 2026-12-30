// The repository of each Jira project, in which the search for a first prompt looks. A person chooses it one time.

import {
	arr,
	type FacetHost,
	json,
	method,
	nullable,
	obj,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { Location } from "@earendil-works/pi-roam/v1/harness";
import { jiraBoardPlugin } from "./plugin.ts";

const which = {
	/** Which Jira: `placeOf` in `config.ts`. */
	place: str(),
	/** The id of the project in Jira. */
	project: str(),
};

const Repositories = jiraBoardPlugin.table("repositories", {
	version: 1,
	columns: { ...which, repository: json(Location, { version: 1 }) },
	key: ["place", "project"],
	indexes: {},
});

const Row = obj({ ...which, repository: Location });

/** Far more than anybody chooses by hand. */
const ROWS_MAX = 5_000;

/** The repositories, once per server. */
export const RepositoryStore = jiraBoardPlugin.local("repository-store", {
	version: 1,
	params: {},
	members: { rows: arr(Row), choose: method(obj({ ...which, repository: nullable(Location) })) },
});

/** A project of a Jira. */
export type Which = { readonly place: string; readonly project: string };

/** The repository of a project; `null`: nobody chose one. */
export const repositoryOf = (rows: readonly Static<typeof Row>[], { place, project }: Which): Location | null =>
	rows.find((one) => one.place === place && one.project === project)?.repository ?? null;

/** Serves `RepositoryStore` on `host`. */
export function serveRepositoryStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(RepositoryStore, (_params, self) => {
		const table = self.table(Repositories);
		return {
			rows: self.query(
				table,
				query(Repositories).orderBy((row) => row.place),
				ROWS_MAX,
			),
			choose: ({ place, project, repository }, ctx) =>
				self.tx(async (tx) => {
					if (repository === null) tx.delete(table, { place, project });
					else tx.put(table, { place, project, repository });
					return null;
				}, ctx),
		};
	});
}
