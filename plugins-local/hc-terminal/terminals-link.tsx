// The owner's link to the picker of terminals in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { TerminalIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { terminalPath, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcTerminalPlugin } from "./plugin.ts";
import styles from "./terminals-link.module.css";

const PICKER = terminalPath();

/** The link; nothing for a person who is not an owner. */
export function TerminalsLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={hcTerminalPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-hc-terminals-link=""
				hierarchy="tertiary"
				href={linkHref(PICKER)}
				iconStart={<TerminalIcon />}
			>
				<span className={styles.name}>{t("open")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
