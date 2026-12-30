// The page side: the page of the documents, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MenuBookIcon, pageHold, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { DocsApp } from "./address.ts";
import { DocsView } from "./docs-view.tsx";
import { useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { docsitePlugin } from "./plugin.ts";
import { shownRoute, useBarLink } from "./route.ts";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: DocsApp,
		title: messages.message("title"),
		icon: MenuBookIcon,
		component: DocsView,
		route: shownRoute,
		listed: false,
	});
	pageHold(self, DocsLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function DocsLink() {
	const owner = useOwner();
	const link = useBarLink();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={docsitePlugin.id("open")}>
			<ButtonLink
				{...link}
				aria-label={t("title")}
				data-docsite-link=""
				hierarchy="tertiary"
				iconStart={<MenuBookIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
