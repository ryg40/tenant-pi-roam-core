// The home plugin on the server (target §21, "Home"): at its start it offers the install's default app
// (`offer.ts`: the home app; in the core edition the start app).
// Only while none is set (`Things.offerDefaultApp`: one write that checks and sets). A default once set never goes back
// to none, so an owner's choice is never replaced and the check is the record: no store of its own. The core's first offer also
// replaces the home app, which it can't tell from a Home an owner chose before that.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { OFFER } from "./offer.ts";
import { homePlugin } from "./plugin.ts";

export default defineFacet((host) => {
	contribute(host, homePlugin.id("default"), (self) => {
		// One pass when it goes live: a pass that fails runs again after its backoff.
		self.onLive(async (ctx) => {
			await (await ctx.get(Things, {})).offerDefaultApp(OFFER, ctx);
		});
	});
});
