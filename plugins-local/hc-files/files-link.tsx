// The owner's link to the Files page in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { FolderIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import styles from "./files-link.module.css";
import { useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcFilesPlugin } from "./plugin.ts";
import { filesPath } from "./route.ts";

/** The link; nothing for a person who is not an owner. */
export function FilesLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={hcFilesPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-hc-files-link=""
				hierarchy="tertiary"
				href={linkHref(filesPath(null))}
				iconStart={<FolderIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
