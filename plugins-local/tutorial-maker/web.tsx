// The page side: the page Tutorial Maker, and the owner's link to it in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MenuBookIcon, pageHold, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { MakerApp, makerPath, makerRoute, useOwner } from "./hold.ts";
import { MakerView } from "./maker-view.tsx";
import { messages } from "./messages.ts";
import { makerPlugin } from "./plugin.ts";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: MakerApp,
		title: messages.message("title"),
		icon: MenuBookIcon,
		component: MakerView,
		route: makerRoute,
		listed: false,
	});
	pageHold(self, MakerLink);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function MakerLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={makerPlugin.id("open")}>
			<ButtonLink
				aria-label={t("title")}
				hierarchy="tertiary"
				href={linkHref(makerPath())}
				iconStart={<MenuBookIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
