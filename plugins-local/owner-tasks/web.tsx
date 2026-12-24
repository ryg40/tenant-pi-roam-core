// The page side: the Owner tasks page, and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, InboxIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { TasksApp } from "./hold.ts";
import { messages } from "./messages.ts";
import { TasksLink } from "./tasks-link.tsx";
import { TasksView } from "./tasks-view.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: TasksApp,
		title: messages.message("title"),
		icon: InboxIcon,
		component: TasksView,
		listed: false,
	});
	pageHold(self, TasksLink);
	self.contribute(Translations, messages.translations);
});
