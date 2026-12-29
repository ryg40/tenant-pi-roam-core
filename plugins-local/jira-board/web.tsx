// The page side: the Jira board page, and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, pageHold } from "@earendil-works/pi-roam/v1/web";
import { BoardPage } from "./board-page.tsx";
import { JiraBoardApp, shownRoute } from "./hold.ts";
import { BoardIcon } from "./icons.tsx";
import { JiraBoardLink } from "./jira-board-link.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: JiraBoardApp,
		title: messages.message("title"),
		icon: BoardIcon,
		component: BoardPage,
		listed: false,
		route: shownRoute,
	});
	pageHold(self, JiraBoardLink);
	self.contribute(Translations, messages.translations);
});
