// The page side: the pages of Travelr and Walkr, and the owner's links to them in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	HowToVoteIcon,
	pageHold,
	StepsIcon,
	useHeld,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { TravelrApp, travelrPath, travelrRoute, useOwner, WalkrApp, walkrPath, walkrRoute } from "./hold.ts";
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
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const waiting = useHeld(WalkrWaiting, {}, ["count", "failed"]);
	const { count, failed } = waiting.kind === "ready" ? waiting.held.data : { count: null, failed: false };
	const none = !failed && (count ?? 0) === 0;
	return (
		<>
			<TitleBarItem id={servrPlugin.id("open-travelr")}>
				<ButtonLink
					aria-label={t("travelr")}
					data-servr-link="travelr"
					hierarchy="tertiary"
					href={linkHref(travelrPath({ kind: "overview" }))}
					iconStart={<StepsIcon />}
				>
					<span className={styles.name}>{t("travelr")}</span>
				</ButtonLink>
			</TitleBarItem>
			<TitleBarItem id={servrPlugin.id("open-walkr")}>
				<ButtonLink
					aria-label={none ? t("walkr") : t("walkrWaiting", failed ? null : count)}
					data-servr-link="walkr"
					hierarchy="tertiary"
					href={linkHref(walkrPath({ kind: "listed" }))}
					iconStart={<HowToVoteIcon />}
				>
					<span className={styles.name}>{t("walkr")}</span>
					{none ? null : (
						<span className={styles.count} data-servr-waiting="">
							{failed ? "?" : count}
						</span>
					)}
				</ButtonLink>
			</TitleBarItem>
		</>
	);
}
