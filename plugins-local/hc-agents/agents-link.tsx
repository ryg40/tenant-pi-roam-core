// The owner's link to the Agents page in the title bar, with the count of the agents that need the owner. Its id ends in
// `.alarm` while there is one: `tenant.bar` keeps such an entry in the bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { homePath, SmartToyIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import styles from "./agents-link.module.css";
import { AgentsApp, useAgents, useOnline, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcAgentsPlugin } from "./plugin.ts";

const PAGE = homePath([], AgentsApp);

/** The link; nothing for a person who is not an owner. */
export function AgentsLink() {
	const owner = useOwner();
	const agents = useAgents(["needsYou"]);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	const count = agents.kind === "ready" && online ? (agents.held.data.needsYou ?? 0) : 0;
	return (
		<TitleBarItem id={hcAgentsPlugin.id(count > 0 ? "alarm" : "open")}>
			<ButtonLink
				aria-label={count > 0 ? t("openNeedsYou", count) : t("open")}
				data-hc-agents-link={count}
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<SmartToyIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
				{count > 0 ? <span className={styles.count}>{t("count", count)}</span> : null}
			</ButtonLink>
		</TitleBarItem>
	);
}
