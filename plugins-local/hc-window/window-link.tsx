// The owner's link to the window in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useOwner, windowPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcWindowPlugin } from "./plugin.ts";
import styles from "./window-link.module.css";

const PAGE = windowPath();

/** The link; nothing for a person who is not an owner. */
export function WindowLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={hcWindowPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-hc-window-link=""
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<ViewColumn2Icon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
