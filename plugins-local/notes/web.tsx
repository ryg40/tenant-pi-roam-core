// The web facet: the Notes page and the owner's link to it in the title bar.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, EditSquareIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { NotesLink } from "./notes-link.tsx";
import { NotesView } from "./notes-view.tsx";
import { NotesApp, notesRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this page is for owners. They get the link in the title bar.
	appView(self, {
		id: NotesApp,
		title: messages.message("title"),
		icon: EditSquareIcon,
		component: NotesView,
		route: notesRoute,
		listed: false,
	});
	pageHold(self, NotesLink);
	self.contribute(Translations, messages.translations);
});
