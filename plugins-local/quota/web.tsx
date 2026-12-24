// The page side: the Quota page, and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MonitoringIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { QuotaApp } from "./hold.ts";
import { messages } from "./messages.ts";
import { QuotaLink } from "./quota-link.tsx";
import { QuotaView } from "./quota-view.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: QuotaApp,
		title: messages.message("title"),
		icon: MonitoringIcon,
		component: QuotaView,
		listed: false,
	});
	pageHold(self, QuotaLink);
	self.contribute(Translations, messages.translations);
});
