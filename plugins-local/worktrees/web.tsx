// The page side: the page of the worktrees, and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, CallSplitIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { folderRoute, WorktreesApp } from "./route.ts";
import { WorktreesLink } from "./worktrees-link.tsx";
import { WorktreesView } from "./worktrees-view.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: WorktreesApp,
		title: messages.message("title"),
		icon: CallSplitIcon,
		component: WorktreesView,
		route: folderRoute,
		listed: false,
	});
	pageHold(self, WorktreesLink);
	self.contribute(Translations, messages.translations);
});
