// The page side: the pages of Travelr and Walkr, and the owner's links to them in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, HowToVoteIcon, pageHold, StepsIcon, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { TravelrApp, travelrRoute, useBarLink, useOnline, useOwner, WalkrApp, walkrRoute } from "./hold.ts";
import { messages } from "./messages.ts";
import { servrPlugin } from "./plugin.ts";
import { TravelrView } from "./travelr-view.tsx";
import { WalkrWaiting } from "./walkr-own.ts";
import { WalkrView } from "./walkr-view.tsx";
import styles from "./web.module.css";

export default defineFacet((_host, self) => {
	// Not listed: a listed app shows for everyone, and these are for owners. They get the links in the title bar.
	appView(self, {
		id: TravelrApp,
		title: messages.message("travelr"),
		icon: StepsIcon,
		component: TravelrView,
		route: travelrRoute,
		listed: false,
	});
	appView(self, {
		id: WalkrApp,
		title: messages.message("walkr"),
		icon: HowToVoteIcon,
		component: WalkrView,
		route: walkrRoute,
		listed: false,
	});
	pageHold(self, Links);
	self.contribute(Translations, messages.translations);
});

/** The links; nothing for a person who is not an owner. */
function Links() {
	return useOwner() ? <OwnerLinks /> : null;
}

function OwnerLinks() {
	const travelr = useBarLink(TravelrApp);
	const walkr = useBarLink(WalkrApp);
	const { t } = useMessages(messages);
	const waiting = useHeld(WalkrWaiting, {}, ["count", "failed"]);
	const online = useOnline();
	// Without the connection to Pi the count is old, and no one knows it now.
	const { count, failed } =
		waiting.kind !== "ready"
			? { count: null, failed: false }
			: online
				? waiting.held.data
				: { count: null, failed: true };
	const none = !failed && (count ?? 0) === 0;
	return (
		<>
			<TitleBarItem id={servrPlugin.id("open-travelr")}>
				<ButtonLink
					{...travelr}
					aria-label={t("travelr")}
					data-servr-link="travelr"
					hierarchy="tertiary"
					iconStart={<StepsIcon />}
				>
					<span className={styles.name}>{t("travelr")}</span>
				</ButtonLink>
			</TitleBarItem>
			<TitleBarItem id={servrPlugin.id("open-walkr")}>
				<ButtonLink
					{...walkr}
					aria-label={none ? t("walkr") : t("walkrWaiting", failed ? null : count)}
					data-servr-link="walkr"
					hierarchy="tertiary"
					iconStart={<HowToVoteIcon />}
				>
					<span className={styles.name}>{t("walkr")}</span>
					{none ? null : (
						<span className={styles.count} data-tenant-bar-count="">
							{failed ? "?" : count}
						</span>
					)}
				</ButtonLink>
			</TitleBarItem>
		</>
	);
}
