// The server side: the page may draw a picture that it made itself, for the export as PNG. It holds no data.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";

// roam-test: keeps no state
export default defineFacet((_host, self) => {
	self.contribute(Http, { csp: { "img-src": ["blob:"] }, routes: {} });
});
