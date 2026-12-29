// The server side of the plugin: Travelr, Walkr, the address of servr, and the config file that both pages read.

import { defineFacet, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { ConfigFiles } from "@earendil-works/pi-roam/v1/server";
import { ServrFile } from "./own.server.ts";
import { serveServrAddress } from "./servr-address.ts";
import { servrOrigin } from "./store-host.ts";
import { serveTravelr } from "./travelr-server.ts";
import { serveWalkr } from "./walkr-server.ts";

export default defineFacet((host: FacetHost<PiRoamPrincipal>, self) => {
	self.contribute(ConfigFiles, [ServrFile]);
	serveTravelr(host);
	serveWalkr(host);
	serveServrAddress(host, servrOrigin);
});
