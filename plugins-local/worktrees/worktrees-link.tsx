// The owner's link to the worktrees in the title bar. `tenant.bar` puts it behind its button "Pages".

import { ButtonLink } from "@earendil-works/elanor-react";
import { CallSplitIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { worktreesPlugin } from "./plugin.ts";
import { pathTo } from "./route.ts";
import styles from "./worktrees-link.module.css";

/** The link; nothing for a person who is not an owner. */
export function WorktreesLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={worktreesPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-worktrees-link=""
				hierarchy="tertiary"
				href={linkHref(pathTo(null))}
				iconStart={<CallSplitIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
