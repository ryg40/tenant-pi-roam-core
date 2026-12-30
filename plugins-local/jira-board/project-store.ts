// The projects that a person ticked in the settings, with their choices for the fields. One table for all Jiras: a
// project of another Jira is another project, also under the same key and id. The gate of each write reads it here.

import {
	arr,
	bool,
	type FacetHost,
	int,
	json,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { DEMO_PLACE, DEMO_PROJECTS } from "./demo-data.ts";
import { Saved } from "./own.ts";
import { jiraBoardPlugin } from "./plugin.ts";

// Stored: a change of one of these shapes needs a new version of the column (`apps/roam/docs/data.md`). So they are
// written down here once more, without the limits that `own.ts` checks on the way in.
const Part = oneOf("priority", "assignee", "points", "epic", "labels", "due");

const Value = union([
	obj({ kind: lit("text"), text: str() }),
	obj({ kind: lit("words"), words: arr(str()) }),
	obj({ kind: lit("picked"), picked: arr(obj({ id: str(), name: str() })) }),
]);

/** What a person chose for a project. What is not here is as at first. */
const Choices = obj({
	/** The parts that a card, and the ticket beside the board, leave out. */
	cardOff: arr(Part),
	ticketOff: arr(Part),
	/** The other fields that the ticket shows, by id. */
	ticketOn: arr(str()),
	/** Whether "New ticket" of a type shows a field. */
	form: arr(obj({ type: str(), field: str(), on: bool() })),
	/** What a field is filled in with. */
	values: arr(obj({ field: str(), value: Value })),
	/** The `id` of the status that finished work goes to. */
	goal: nullable(str()),
});

/** What a person chose for a project. */
export type Choices = Static<typeof Choices>;

const columns = {
	/** Which Jira: `placeOf` in `config.ts`. */
	place: str(),
	/** The id of the project in Jira: it stays when Jira renames the key. */
	id: str(),
	key: str(),
	name: str(),
	ticked: bool(),
	/** Rises with each change; 0: nobody changed anything. */
	revision: int(),
};

const StoredProject = obj({ ...columns, choices: Choices });

/** A project of the table. */
export type StoredProject = Static<typeof StoredProject>;

const Projects = jiraBoardPlugin.table("projects", {
	version: 1,
	columns: { ...columns, choices: json(Choices, { version: 1 }) },
	key: ["place", "id"],
	indexes: {},
});

/** Far more than anybody ticks by hand. */
const PROJECTS_MAX = 5_000;

const Which = { place: str(), id: str() };

/** The table, once per server. */
export const ProjectStore = jiraBoardPlugin.local("project-store", {
	version: 1,
	params: {},
	members: {
		/** Every row. `projectsAt` gives those of one Jira. */
		projects: arr(StoredProject),
		/** Whether the project is ticked at this moment. */
		allowed: method(obj(Which), bool()),
		/** Unticking keeps the choices. `revision`: the one that the page showed; with an older one nothing changes. */
		tick: method(obj({ ...Which, key: str(), name: str(), on: bool(), revision: int() }), Saved),
		/** Puts `choices` in the place of those of `revision`. */
		choose: method(obj({ ...Which, revision: int(), choices: Choices }), Saved),
		/** Takes over the keys and names that Jira has now. That is no change of a person: the revision stays. */
		rename: method(obj({ place: str(), projects: arr(obj({ id: str(), key: str(), name: str() })) })),
	},
});

/** Nothing chosen: every project begins so. */
const NOTHING: Choices = { cardOff: [], ticketOff: [], ticketOn: [], form: [], values: [], goal: null };

const DEMO_ROWS: readonly StoredProject[] = DEMO_PROJECTS.map(({ id, key, name }) => ({
	...{ place: DEMO_PLACE, id, key, name },
	...{ ticked: true, revision: 0, choices: NOTHING },
}));

/** The projects of one Jira. Those of the demo are there, ticked, before anybody changed one. */
export function projectsAt(stored: readonly StoredProject[], place: string | undefined): StoredProject[] {
	const its = stored.filter((row) => row.place === place);
	if (place !== DEMO_PLACE) return its;
	return [...its, ...DEMO_ROWS.filter(({ id }) => !its.some((row) => row.id === id))];
}

/** Those of them that are ticked. */
export const tickedAt = (stored: readonly StoredProject[], place: string | undefined): StoredProject[] =>
	projectsAt(stored, place).filter(({ ticked }) => ticked);

/** Serves `ProjectStore` on `host`. */
export function serveProjectStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ProjectStore, (_params, self) => {
		const table = self.table(Projects);
		const ofDemo = ({ place, id }: { readonly place: string; readonly id: string }) =>
			DEMO_ROWS.find((row) => row.place === place && row.id === id);
		return {
			projects: self.query(
				table,
				query(Projects).orderBy((row) => row.place),
				PROJECTS_MAX,
			),
			allowed: ({ place, id }, ctx) =>
				self.tx(
					async (tx) => ((await tx.get(table, { place, id })) ?? ofDemo({ place, id }))?.ticked ?? false,
					ctx,
				),
			tick: ({ on, revision, key, name, ...which }, ctx) =>
				self.tx(async (tx) => {
					const now = (await tx.get(table, which)) ?? ofDemo(which);
					if ((now?.revision ?? 0) !== revision) return "changed";
					const choices = now?.choices ?? NOTHING;
					tx.put(table, { ...which, key, name, ticked: on, revision: revision + 1, choices });
					return "saved";
				}, ctx),
			choose: ({ revision, choices, ...which }, ctx) =>
				self.tx(async (tx) => {
					const now = (await tx.get(table, which)) ?? ofDemo(which);
					if (now === undefined || now.revision !== revision) return "changed";
					tx.put(table, { ...now, revision: revision + 1, choices });
					return "saved";
				}, ctx),
			rename: ({ place, projects }, ctx) =>
				self.tx(async (tx) => {
					for (const { id, key, name } of projects) {
						const now = await tx.get(table, { place, id });
						if (now !== undefined && (now.key !== key || now.name !== name))
							tx.update(table, { place, id }, { key, name });
					}
					return null;
				}, ctx),
		};
	});
}
