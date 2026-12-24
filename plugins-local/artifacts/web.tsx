// The page side: the page of the stored pages, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, DescriptionIcon, pageHold, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { ArtifactsView } from "./artifacts-view.tsx";
import { ArtifactsApp, pathTo, shownRoute, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { artifactsPlugin } from "./plugin.ts";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: ArtifactsApp,
		title: messages.message("title"),
		icon: DescriptionIcon,
		component: ArtifactsView,
		route: shownRoute,
		listed: false,
	});
	pageHold(self, ArtifactsLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function ArtifactsLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={artifactsPlugin.id("open")}>
			<ButtonLink
				aria-label={t("title")}
				data-artifacts-link=""
				hierarchy="tertiary"
				href={linkHref(pathTo({ kind: "pages" }))}
				iconStart={<DescriptionIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
