// The page side: the page Diagram Creator, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, pageHold, ShapesIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { DiagramView } from "./diagram-view.tsx";
import { DIAGRAM_PATH, DiagramApp, diagramRoute, useOwner } from "./hold.ts";
import styles from "./link.module.css";
import { messages } from "./messages.ts";
import { diagramPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: DiagramApp,
		title: messages.message("title"),
		icon: ShapesIcon,
		component: DiagramView,
		route: diagramRoute,
		listed: false,
	});
	pageHold(self, DiagramLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. It reads nothing of the tables. */
function DiagramLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={diagramPlugin.id("open")}>
			<ButtonLink
				aria-label={t("title")}
				hierarchy="tertiary"
				href={linkHref(DIAGRAM_PATH)}
				iconStart={<ShapesIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
