// The server side: the store, and what owners hold of it.

import { defineFacet, type FacetHost, type KindName, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, OneThing } from "@earendil-works/pi-roam/v1/server";
import { Todos } from "./own.ts";
import { projectOf } from "./project.ts";
import { Store, serveStore } from "./store.ts";

/**
 * The kind of the one thing that stands for the computer of the Pi: `ThisDevice` of `/v1/environments`. Its name only,
 * since a test of a plugin with its own `node_modules` cannot build a server facet that imports that contract.
 */
const THIS_DEVICE = "pi.environments.this-device" as KindName;

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveStore(host);
	host.serve(
		Todos,
		(_params, _principal, _admitted, self) => {
			const store = self.get(Store, {});
			return {
				// Whole: the page counts and sorts the lists of all projects.
				todos: self.list("todos", [[store.todos.all, {}]]).value,
				dues: store.dues,
				add: (args, ctx) => store.add(args, ctx),
				tick: (args, ctx) => store.tick(args, ctx),
				edit: (args, ctx) => store.edit(args, ctx),
				remove: (args, ctx) => store.remove(args, ctx),
				take: (args, ctx) => store.take(args, ctx),
				projectOf: async ({ folder, machine }, ctx) => {
					const here =
						machine === null || machine === (await ctx.get(OneThing, { kind: THIS_DEVICE })).thing.value;
					// The same path there can be another repository.
					return here ? projectOf(folder) : folder;
				},
			};
		},
		{ admit: admitOwner },
	);
});
