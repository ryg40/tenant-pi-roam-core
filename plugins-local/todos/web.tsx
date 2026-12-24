// The page side: the page of the lists, the owner's link to it in the title bar, and the panel beside a session.

import { contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, pageHold, TaskAltIcon } from "@earendil-works/pi-roam/v1/web";
import { type SessionPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { projectRoute, TodosApp, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { todosPlugin } from "./plugin.ts";
import { SessionTodos, SessionTodosPane } from "./session-panel.tsx";
import { TodosLink } from "./todos-link.tsx";
import { TodosView } from "./todos-view.tsx";

export default defineFacet((host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: TodosApp,
		title: messages.message("title"),
		icon: TaskAltIcon,
		component: TodosView,
		route: projectRoute,
		listed: false,
	});
	contribute(host, todosPlugin.id("panel-entry"), (own) => {
		// The panel is in the "+" menu of a session, which is for everyone: the entry is there only for an owner.
		const panel = own.writable<readonly SessionPart[]>([]);
		own.contribute(SessionParts, panel);
		const offer = (owner: boolean) => panel.set(owner ? [PANEL] : []);
		pageHold(own, () => <ForOwner onOwner={offer} />);
	});
	self.contribute(Translations, messages.translations);
});

const PANEL = sidePart({
	token: SessionTodosPane,
	title: messages.message("title"),
	icon: TaskAltIcon,
	component: SessionTodos,
});

/** The link for an owner. Tells `onOwner` whether the person is one. */
function ForOwner({ onOwner }: { readonly onOwner: (owner: boolean) => void }) {
	const owner = useOwner();
	useEffect(() => onOwner(owner), [owner, onOwner]);
	return owner ? <TodosLink /> : null;
}
