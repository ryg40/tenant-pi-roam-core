// The page side: the page of the agents' setup, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, BuildIcon, pageHold, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { pathTo, SetupApp, sectionRoute, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { configuratrPlugin } from "./plugin.ts";
import { SetupView } from "./setup-view.tsx";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: SetupApp,
		title: messages.message("title"),
		icon: BuildIcon,
		component: SetupView,
		route: sectionRoute,
		listed: false,
	});
	pageHold(self, SetupLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function SetupLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={configuratrPlugin.id("open")}>
			<ButtonLink
				aria-label={t("title")}
				data-setup-link=""
				hierarchy="tertiary"
				href={linkHref(pathTo("skills"))}
				iconStart={<BuildIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
