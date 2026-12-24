// The server side: one follower of the local core for the plugin's life, and what it sees for owners.

import { defineFacet, type FacetHost, method, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { corePath } from "./core-link.ts";
import { followCore } from "./follow.ts";
import { Layouts } from "./layouts.ts";
import { Arranged, HcWindow, Order, Overview } from "./own.ts";
import { hcWindowPlugin } from "./plugin.ts";

/**
 * The view, kept while the plugin runs and not only while a page shows it: the end of a work counts as news only to
 * who saw it going on (`seenAfter`), and a new terminal gets its pane also when nobody looks (`Layouts`).
 */
const Followed = hcWindowPlugin.local("followed", {
	version: 1,
	params: {},
	members: { overview: Overview, arrange: method(Order, Arranged) },
});

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	host.serve(Followed, (_params, self) => {
		const overview = self.writable<Overview>({ kind: "connecting" });
		const layouts = new Layouts();
		self.onLive((ctx) => followCore(corePath(), (now) => overview.set(now), layouts, ctx));
		return { overview: self.derive([overview], ([now]) => now), arrange: (order) => layouts.arrange(order) };
	});
	host.serve(
		HcWindow,
		(_params, _principal, _admitted, self) => {
			const followed = self.get(Followed, {});
			return { overview: followed.overview, arrange: (order, ctx) => followed.arrange(order, ctx) };
		},
		{ admit: admitOwner },
	);
});
