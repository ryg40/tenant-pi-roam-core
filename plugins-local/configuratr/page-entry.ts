// Says whether the plugin has something to show here, so that its page has an entry only then. Every plugin that is
// built into the core and needs another program or a folder has this same file, because a plugin cannot import from
// another one: change all of them together.

import { type FacetHost, type PiRoamPrincipal, type Self, sleep } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { PageEntry } from "./own.ts";

/** The pause between two looks: so long after an install the entry appears, without a restart. */
const AGAIN_MS = 30_000;

/** Serves `PageEntry` to owners. `lookFor` gives the look, which runs while a page of an owner is open. */
export function servePageEntry(
	host: FacetHost<PiRoamPrincipal>,
	lookFor: (own: Self<PiRoamPrincipal>) => () => Promise<boolean>,
): void {
	host.serve(
		PageEntry,
		(_params, _principal, _admitted, own) => {
			const look = lookFor(own);
			const shows = own.writable(false);
			own.onLive(async (ctx) => {
				for (;;) {
					shows.set(await look());
					await sleep(AGAIN_MS, ctx);
				}
			});
			return { shows: own.derive([shows], ([now]) => now) };
		},
		{ admit: admitOwner },
	);
}
