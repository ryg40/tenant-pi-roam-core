// The page side: the Files page, and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, FolderIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { FilesLink } from "./files-link.tsx";
import { FilesView } from "./files-view.tsx";
import { messages } from "./messages.ts";
import { FilesApp, filesRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: FilesApp,
		title: messages.message("title"),
		icon: FolderIcon,
		component: FilesView,
		route: filesRoute,
		listed: false,
	});
	pageHold(self, FilesLink);
	self.contribute(Translations, messages.translations);
});
