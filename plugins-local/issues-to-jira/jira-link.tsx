// The owner's link to the page in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { PublishedWithChangesIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { pathTo } from "./hold.ts";
import styles from "./jira-link.module.css";
import { messages } from "./messages.ts";
import { jiraPlugin } from "./plugin.ts";

const PAGE = pathTo({ part: "issues", repository: null });

/** The link. */
export function JiraLink() {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	return (
		<TitleBarItem id={jiraPlugin.id("open")}>
			<ButtonLink
				aria-label={t("title")}
				data-jira-open=""
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<PublishedWithChangesIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
