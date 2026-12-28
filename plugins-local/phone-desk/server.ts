// Server facet of `tenant.phone-desk`: wires the SQLite press store, question sources, and HTTP routes.

import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { createDialogsSource } from "./dialogs.ts";
import { createReportsSource } from "./reports.ts";
import { serveRoutes } from "./routes.ts";
import { serveStore } from "./store.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveStore(host);
	serveRoutes(host, [createDialogsSource(host), createReportsSource()]);
});
