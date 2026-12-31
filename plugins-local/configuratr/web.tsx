// The page side: the page of the agents' setup, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, BuildIcon, pageHold, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { SetupApp, sectionRoute, useBarLink, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { configuratrPlugin } from "./plugin.ts";
import { SetupView } from "./setup-view.tsx";
import { usePageEntry } from "./use-page-entry.ts";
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

const PAGES = [SetupApp];

/** The link; nothing for a person who is not an owner, or without a servr. */
function SetupLink() {
	const shows = usePageEntry(useOwner(), PAGES);
	const link = useBarLink();
	const { t } = useMessages(messages);
	if (!shows) return null;
	return (
		<TitleBarItem id={configuratrPlugin.id("open")}>
			<ButtonLink
				{...link}
				aria-label={t("title")}
				data-setup-link=""
				hierarchy="tertiary"
				iconStart={<BuildIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
