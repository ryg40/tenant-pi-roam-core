// The server side: the store, the stars that each owner holds of it, and "Find prompts". A person who goes takes their rows
// along.

import { contribute, defineFacet, type FacetHost, forbidden, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, PersonsRemoved } from "@earendil-works/pi-roam/v1/server";
import { serveFinding } from "./find-server.ts";
import { Ratings } from "./own.ts";
import { usefulPromptsPlugin } from "./plugin.ts";
import { Store, serveStore } from "./store.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveStore(host);
	serveFinding(host);
	host.serve(
		Ratings,
		(_params, principal, _admitted, self) => {
			// `admitOwner` lets only persons in, which its type does not say.
			if (principal.kind !== "person") throw forbidden("useful-prompts: only a person has stars");
			const { person } = principal;
			const store = self.get(Store, {});
			return {
				ratings: self.list("ratings", [[store.ratings.of, { person }]]).value,
				rate: (rating, ctx) => store.rate({ person, rating }, ctx),
				unrate: ({ name }, ctx) => store.unrate({ person, name }, ctx),
			};
		},
		{ admit: admitOwner },
	);
	contribute(host, usefulPromptsPlugin.id("forget"), (self) => {
		const store = self.get(Store, {});
		self.contribute(PersonsRemoved, async (persons, ctx) => {
			await store.forget({ persons: [...persons] }, ctx);
		});
	});
});
