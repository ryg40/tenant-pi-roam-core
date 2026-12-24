// The server side of the plugin: Travelr, Walkr, and the config file that both read.

import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ConfigFiles } from "@earendil-works/pi-roam/v1/server";
import { ServrFile } from "./own.server.ts";
import { serveTravelr } from "./travelr-server.ts";
import { serveWalkr } from "./walkr-server.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [ServrFile]);
	serveTravelr(host);
	serveWalkr(host);
});
