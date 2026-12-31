// The server side of the plugin: Travelr, its work for other plugins, Walkr, the address of servr, and the config file
// that both pages read.

import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ConfigFiles, configFile } from "@earendil-works/pi-roam/v1/server";
import { folderOf, ServrFile } from "./own.server.ts";
import { servePageEntry } from "./page-entry.ts";
import { serveServrAddress } from "./servr-address.ts";
import { hasServr, servrOrigin } from "./store-host.ts";
import { serveTravelr } from "./travelr-server.ts";
import { serveWalkr } from "./walkr-server.ts";
import { serveWork } from "./work.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [ServrFile]);
	serveTravelr(host);
	serveWork(host);
	serveWalkr(host);
	serveServrAddress(host, servrOrigin);
	servePageEntry(host, (own) => {
		const settings = own.follow(configFile(own, ServrFile).attach);
		return () => hasServr(folderOf(settings.value));
	});
});
