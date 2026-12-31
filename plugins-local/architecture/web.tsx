// The page side: the Architecture page, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, LayersIcon, pageHold, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useOwner } from "./hold.ts";
import styles from "./link.module.css";
import { messages } from "./messages.ts";
import { architecturePlugin } from "./plugin.ts";
import { ArchitectureApp, PAGE, tablesRoute } from "./route.ts";
import { TablesView } from "./tables-view.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: ArchitectureApp,
		title: messages.message("title"),
		icon: LayersIcon,
		component: TablesView,
		route: tablesRoute,
		listed: false,
	});
	pageHold(self, ArchitectureLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function ArchitectureLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={architecturePlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-architecture-link=""
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<LayersIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
