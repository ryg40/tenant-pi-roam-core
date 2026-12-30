// The page side: the page, the owner's link to it in the title bar, the panel beside a session, the ticket card for
// other plugins, and the part in the panel of a ticket of the Jira board.

import { contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	Components,
	command,
	componentOf,
	PublishedWithChangesIcon,
	pageHold,
} from "@earendil-works/pi-roam/v1/web";
import { type SessionPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { NextIssue, PreviousIssue } from "./commands.ts";
import { TicketCard } from "./contract.web.ts";
import { JiraApp, shownRoute, useOwner } from "./hold.ts";
import { TicketPlace } from "./jira-board.web.ts";
import { JiraLink } from "./jira-link.tsx";
import { messages } from "./messages.ts";
import { jiraPlugin } from "./plugin.ts";
import { SessionIssues, SessionIssuesPane } from "./session-panel.tsx";
import { TicketCardView } from "./ticket-card.tsx";
import { TicketWork } from "./ticket-work.tsx";
import { JiraView } from "./view.tsx";

export default defineFacet((host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: JiraApp,
		title: messages.message("title"),
		icon: PublishedWithChangesIcon,
		component: JiraView,
		route: shownRoute,
		listed: false,
	});
	command(self, NextIssue);
	command(self, PreviousIssue);
	contribute(host, jiraPlugin.id("panel-entry"), (own) => {
		// The panel is in the "+" menu of a session, which is for everyone: the entry is there only for an owner.
		const panel = own.writable<readonly SessionPart[]>([]);
		own.contribute(SessionParts, panel);
		const offer = (owner: boolean) => panel.set(owner ? [PANEL] : []);
		pageHold(own, () => <ForOwner onOwner={offer} />);
	});
	self.contribute(Components, [componentOf(TicketCard, TicketCardView), componentOf(TicketPlace, TicketWork)]);
	self.contribute(Translations, messages.translations);
});

const PANEL = sidePart({
	token: SessionIssuesPane,
	title: messages.message("title"),
	icon: PublishedWithChangesIcon,
	component: SessionIssues,
});

/** The link for an owner. Tells `onOwner` whether the person is one. */
function ForOwner({ onOwner }: { readonly onOwner: (owner: boolean) => void }) {
	const owner = useOwner();
	useEffect(() => onOwner(owner), [owner, onOwner]);
	return owner ? <JiraLink /> : null;
}
