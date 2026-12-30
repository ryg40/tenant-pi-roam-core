// The owner's link to the page in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useOtherTabs } from "./draft.ts";
import { pathTo, useOwner } from "./hold.ts";
import { BoardIcon } from "./icons.tsx";
import styles from "./jira-board-link.module.css";
import { messages } from "./messages.ts";
import { jiraBoardPlugin } from "./plugin.ts";

const PAGE = pathTo({ kind: "board", board: null, ticket: null });

/** The link; nothing for a person who is not an owner. */
export function JiraBoardLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	// Here, as this stays while the person is on another page.
	useOtherTabs();
	if (!owner) return null;
	return (
		<TitleBarItem id={jiraBoardPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-jira-board-open=""
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<BoardIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
