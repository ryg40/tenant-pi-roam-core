// The page side: mounts the toast area on every page of Pi Roam and registers its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { ToastsHost } from "./toasts-host.tsx";

export default defineFacet((_host, self) => {
	pageHold(self, ToastsHost);
	self.contribute(Translations, messages.translations);
});
