// What the plugin keeps: the role set and the last start of each space, and the favorites. The start is written before the helper runs,
// so a server that ended in between knows afterwards that it does not know the end.

import { randomUUID } from "node:crypto";
import {
	arr,
	bool,
	type Context,
	checkValue,
	EpochMs,
	evolveTable,
	type FacetHost,
	int,
	json,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { isEmptySet, MAX_FAVORITES, sameSet } from "./favorites.ts";
import { type Choice, Favorite, KeptSet, Label, RoleSet, Run, RunV1, Saved, ShownSet, SpaceId } from "./own.ts";
import { hcRolesPlugin } from "./plugin.ts";

/** The plugin's store, once per server. */
export const Store = hcRolesPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Without the choices that this edition does not have, as `set` and `favorites`. The kept rows stay whole. */
		sets: arr(ShownSet),
		runs: arr(Run),
		/** The newest first. */
		favorites: arr(Favorite),
		save: method(KeptSet, Saved),
		/** Keeps a set as a favorite, or takes it away. An empty set is none. */
		favorite: method(obj({ roles: RoleSet, on: bool() }), oneOf("done", "full")),
		/** The kept set of a space; an empty one with revision 0 when there is none. */
		set: method(SpaceId, KeptSet),
		/** Keeps the beginning of a start, unless the set is no longer the one with `revision`. */
		begin: method(obj({ revision: int(), run: Run }), bool()),
		/** Keeps what is known now of a start that is still the last one of its space. */
		note: method(Run),
		/** The last start of each space, as it is kept now. */
		allRuns: method(undefined, arr(Run)),
		/** Says of each start without an end that its end is not known. */
		forget: method(),
	},
});

const Sets = hcRolesPlugin.table("sets", {
	version: 1,
	columns: { space: str(), revision: int(), roles: json(RoleSet, { version: 1 }) },
	key: ["space"],
});

/** `version: 2`: the starts from before say nothing of the permission questions. */
const Runs = evolveTable(
	hcRolesPlugin.table("runs", {
		version: 1,
		columns: { space: str(), run: json(RunV1, { version: 1 }) },
		key: ["space"],
	}),
	(table) => table.json("run", json(Run, { version: 2, migrate: (old) => askedBefore(old as Static<typeof RunV1>) })),
);

const askedBefore = (run: Static<typeof RunV1>): Run => ({
	...run,
	started: run.started.map((agent) => ({ ...agent, unasked: false })),
});

const Favorites = hcRolesPlugin.table("favorites", {
	version: 1,
	columns: { id: str(), at: EpochMs, roles: json(RoleSet, { version: 1 }) },
	key: ["id"],
});

/** More spaces than a machine has. */
const SPACES_MAX = 1_000;

/** More than `MAX_FAVORITES`: those that an edition does not show do not count there, and are kept beside its own. */
const FAVORITES_READ = 200;

const EMPTY: RoleSet = { coordinator: null, researcher: null, worker: null, reviewers: [] };

/** Whether this edition has the model of a choice: the full edition can have kept one of another harness. */
const isKnown = ({ model }: Choice) => checkValue(Label, model) === undefined;

/** A kept set, with "Any" for each role whose model this edition does not have. */
function shownOf({ space, revision, roles }: KeptSet): ShownSet {
	const lost: string[] = [];
	const known = (role: string, choice: Choice | null) => {
		if (choice === null || isKnown(choice)) return choice;
		lost.push(role);
		return null;
	};
	const shown = {
		coordinator: known("coordinator", roles.coordinator),
		researcher: known("researcher", roles.researcher),
		worker: known("worker", roles.worker),
		reviewers: roles.reviewers.filter((choice, at) => known(`reviewer${at + 1}`, choice) !== null),
	};
	return { space, revision, roles: shown, lost };
}

/** Whether this edition has each model of a set. */
const isWhole = ({ coordinator, researcher, worker, reviewers }: RoleSet) =>
	[coordinator, researcher, worker, ...reviewers].every((choice) => choice === null || isKnown(choice));

/** Serves `Store` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const sets = self.table(Sets);
		const runs = self.table(Runs);
		const favorites = self.table(Favorites);
		const liveFavorites = self.query(favorites, query(Favorites), FAVORITES_READ);
		const liveSets = self.query(sets, query(Sets), SPACES_MAX);
		const liveRuns = self.query(runs, query(Runs), SPACES_MAX);
		const allRuns = (ctx: Context) =>
			self.tx(async (tx) => (await tx.page(runs, query(Runs), SPACES_MAX)).items.map(({ run }) => run), ctx);
		return {
			sets: self.derive([liveSets], ([rows]) => rows.map(shownOf)),
			runs: self.derive([liveRuns], ([rows]) => rows.map(({ run }) => run)),
			favorites: self.derive([liveFavorites], ([rows]) =>
				rows.filter(({ roles }) => isWhole(roles)).toSorted((a, b) => b.at - a.at),
			),
			set: (space, ctx) =>
				self.tx(async (tx) => {
					const { revision, roles } = shownOf(
						(await tx.get(sets, { space })) ?? { space, revision: 0, roles: EMPTY },
					);
					return { space, revision, roles };
				}, ctx),
			save: ({ space, revision, roles }, ctx) =>
				self.tx(async (tx) => {
					if (((await tx.get(sets, { space }))?.revision ?? 0) !== revision) return "changed";
					tx.put(sets, { space, revision: revision + 1, roles });
					return "saved";
				}, ctx),
			favorite: ({ roles, on }, ctx) =>
				self.tx(async (tx) => {
					const { items } = await tx.page(favorites, query(Favorites), FAVORITES_READ);
					const same = items.filter((favorite) => sameSet(favorite.roles, roles));
					if (!on) for (const { id } of same) tx.delete(favorites, { id });
					if (!on || same.length > 0 || isEmptySet(roles)) return "done";
					if (items.filter((favorite) => isWhole(favorite.roles)).length >= MAX_FAVORITES) return "full";
					tx.put(favorites, { id: randomUUID(), at: Date.now() as EpochMs, roles });
					return "done";
				}, ctx),
			begin: ({ revision, run }, ctx) =>
				self.tx(async (tx) => {
					if (((await tx.get(sets, { space: run.space }))?.revision ?? 0) !== revision) return false;
					tx.put(runs, { space: run.space, run });
					return true;
				}, ctx),
			note: (run, ctx) =>
				self.tx(async (tx) => {
					const last = await tx.get(runs, { space: run.space });
					if (last?.run.preview === run.preview) tx.put(runs, { space: run.space, run });
					return null;
				}, ctx),
			allRuns,
			forget: async (ctx) => {
				for (const run of await allRuns(ctx)) {
					const sending = run.notice?.state === "sending";
					if (run.state !== "running" && !sending) continue;
					const notice = run.notice === null ? null : { ...run.notice, state: "unknown" as const };
					await self.tx(async (tx) => {
						const state = run.state === "running" ? "unknown" : run.state;
						tx.put(runs, { space: run.space, run: { ...run, state, notice: sending ? notice : run.notice } });
						return null;
					}, ctx);
				}
				return null;
			},
		};
	});
}
