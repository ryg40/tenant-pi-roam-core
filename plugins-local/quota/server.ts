// The server side: reads the files while an owner's page holds the rows, and gives the rows to owners.

import { homedir } from "node:os";
import { defineFacet, type FacetHost, type PiRoamPrincipal, sleep } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { hasReadings } from "./files.ts";
import { READINGS, SOURCES } from "./harnesses.ts";
import { Quota, type Row } from "./own.ts";
import { servePageEntry } from "./page-entry.ts";
import { alarmOf, readRows, worstOf } from "./rows.ts";
import { REFRESH_MS } from "./values.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	// The loop is in the remote object, since it lives only while a page holds it; a local object without params lives
	// as long as the host.
	host.serve(
		Quota,
		(_params, _principal, _admitted, self) => {
			const latest = self.writable<Row[] | null>(null);
			// A timer and no watch: the folder also gets a file for each agent session, and the states change with the time.
			self.onLive(async (ctx) => {
				for (;;) {
					latest.set(await readRows(SOURCES, homedir()));
					await sleep(REFRESH_MS, ctx);
				}
			});
			return {
				rows: self.derive([latest], ([now]) => now),
				worst: self.derive([latest], ([now]) => worstOf(now ?? [])),
				alarm: self.derive([latest], ([now]) => alarmOf(now ?? [])),
			};
		},
		{ admit: admitOwner },
	);
	servePageEntry(host, () => () => hasReadings(homedir(), READINGS));
});
