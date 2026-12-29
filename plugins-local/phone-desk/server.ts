// Server facet of `tenant.phone-desk`: wires the SQLite press store, question sources, chats, HTTP routes, and the page of a sign-in link.

import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { serveAppLink } from "./app-link.ts";
import { serveChatRoutes } from "./chat-routes.ts";
import { createDialogsSource } from "./dialogs.ts";
import { createReportsSource } from "./reports.ts";
import { serveRoutes } from "./routes.ts";
import { serveStore } from "./store.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveStore(host);
	serveRoutes(host, [createDialogsSource(host), createReportsSource()]);
	serveChatRoutes(host);
	serveAppLink(host);
});
