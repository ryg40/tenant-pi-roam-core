// The page side: the page of the role models, the owner's link to it in the title bar, and the parts for the rail of
// `tenant.hc-window`.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	Components,
	componentOf,
	GroupIcon,
	pageHold,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { RolesApp, rolesPath, rolesRoute, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcRolesPlugin } from "./plugin.ts";
import { PanelView, RailPanel } from "./rail-panel.tsx";
import { RailStart, StartView } from "./rail-start.tsx";
import { RailTokens, TokensView } from "./rail-tokens.tsx";
import styles from "./roles.module.css";
import { RolesView } from "./roles-view.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: RolesApp,
		title: messages.message("title"),
		icon: GroupIcon,
		component: RolesView,
		route: rolesRoute,
		listed: false,
	});
	self.contribute(Components, [
		componentOf(RailPanel, PanelView),
		componentOf(RailStart, StartView),
		componentOf(RailTokens, TokensView),
	]);
	pageHold(self, RolesLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function RolesLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={hcRolesPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-hc-roles-link=""
				hierarchy="tertiary"
				href={linkHref(rolesPath())}
				iconStart={<GroupIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
