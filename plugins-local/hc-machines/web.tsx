// The page side: the Machines page, the owner's link to it in the title bar, and the block for the rail of the window.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	Components,
	componentOf,
	homePath,
	LanIcon,
	pageHold,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { MachinesApp, useOwner } from "./hold.ts";
import styles from "./link.module.css";
import { MachinesView } from "./machines-view.tsx";
import { messages } from "./messages.ts";
import { hcMachinesPlugin } from "./plugin.ts";
import { RailPanel, RailPanelView } from "./rail-panel.tsx";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: MachinesApp,
		title: messages.message("title"),
		icon: LanIcon,
		component: MachinesView,
		listed: false,
	});
	self.contribute(Components, [componentOf(RailPanel, RailPanelView)]);
	pageHold(self, MachinesLink);
	self.contribute(Translations, messages.translations);
});

const PAGE = homePath([], MachinesApp);

/** The link; nothing for a person who is not an owner. It reads nothing of hc. */
function MachinesLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={hcMachinesPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-hc-machines-link=""
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<LanIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
