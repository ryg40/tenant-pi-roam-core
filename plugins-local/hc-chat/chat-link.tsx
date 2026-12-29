// The owner's title bar link to Commandr in Coding, or to the page on its own without the window of hc.

import { ButtonLink } from "@earendil-works/elanor-react";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	Apps,
	ForumIcon,
	homePath,
	plugin,
	useLinkHref,
	useMessages,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import styles from "./chat-link.module.css";
import { BesideShown, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcChatPlugin } from "./plugin.ts";
import { ChatApp, homeChatPath } from "./route.ts";

const WindowApp = plugin("tenant.hc-window").app("window");
const COMMANDR = homePath(["~hc", "commandr"], CodingApp);

/** The link; nothing for a person who is not an owner. It reads no list: that costs commands of hc. */
export function ChatLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const apps = useRegistry(Apps)?.byId;
	const route = useRoute();
	const [beside] = usePageSlot(BesideShown);
	if (!owner) return null;
	const alone = route.kind === "home" ? route.app?.app : undefined;
	const path = apps?.has(WindowApp) && apps.has(CodingApp) ? COMMANDR : homeChatPath();
	return (
		<TitleBarItem id={hcChatPlugin.id("open")}>
			<ButtonLink
				aria-current={alone === ChatApp || beside === ChatApp ? "page" : undefined}
				aria-label={t("open")}
				data-hc-chat-link=""
				hierarchy="tertiary"
				href={linkHref(path)}
				iconStart={<ForumIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
