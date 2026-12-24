// The page side: the page of the stored pages, one of them for the window of terminals, and the owner's link to it in the
// title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	Components,
	componentOf,
	DescriptionIcon,
	pageHold,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { ArtifactsView } from "./artifacts-view.tsx";
import { ArtifactsApp, shownRoute, useOwner, useShows, useUnopened, useWayIn } from "./hold.ts";
import { messages } from "./messages.ts";
import { artifactsPlugin } from "./plugin.ts";
import { SplitPage } from "./split-page.ts";
import { SplitPageView } from "./split-view.tsx";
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
	self.contribute(Components, [componentOf(SplitPage, SplitPageView)]);
	self.contribute(Translations, messages.translations);
});

/** The link; nothing for a person who is not an owner. */
function ArtifactsLink() {
	return useOwner() ? <OwnerLink /> : null;
}

function OwnerLink() {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { slugs, failed } = useUnopened();
	const way = useWayIn();
	const shows = useShows();
	const count = slugs?.length ?? 0;
	const none = !failed && count === 0;
	return (
		<TitleBarItem id={artifactsPlugin.id("open")}>
			<ButtonLink
				aria-current={shows ? "page" : undefined}
				aria-label={none ? t("title") : t("titleUnopened", failed ? null : count)}
				data-artifacts-link=""
				hierarchy="tertiary"
				href={linkHref(way)}
				iconStart={<DescriptionIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
				{none ? null : (
					<span className={styles.count} data-tenant-bar-count="">
						{failed ? "?" : count}
					</span>
				)}
			</ButtonLink>
		</TitleBarItem>
	);
}
