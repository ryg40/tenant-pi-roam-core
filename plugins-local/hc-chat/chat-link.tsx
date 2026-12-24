// The owner's link to the Chat page in the title bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { ForumIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import styles from "./chat-link.module.css";
import { useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcChatPlugin } from "./plugin.ts";
import { chatPath } from "./route.ts";

/** The link; nothing for a person who is not an owner. It reads no list: that costs commands of hc. */
export function ChatLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={hcChatPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-hc-chat-link=""
				hierarchy="tertiary"
				href={linkHref(chatPath(null))}
				iconStart={<ForumIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
