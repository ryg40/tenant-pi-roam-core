// The owner's link to the page in the title bar: beside the coordinator in the window of hc where there is one, else the
// page on its own.

import { ButtonLink } from "@earendil-works/elanor-react";
import {
	Apps,
	ForumIcon,
	homePath,
	plugin,
	useLinkHref,
	useMessages,
	useNarrowViewport,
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

/** The window of the plugin `tenant.hc-window`, and the piece of its address that names a page beside the coordinator. */
const WindowApp = plugin("tenant.hc-window").app("window");
const BESIDE = "~beside";

/** The link; nothing for a person who is not an owner. It reads no list: that costs commands of hc. */
export function ChatLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const hasWindow = useRegistry(Apps)?.byId.has(WindowApp) ?? false;
	const route = useRoute();
	const [beside] = usePageSlot(BesideShown);
	if (!owner) return null;
	const alone = route.kind === "home" ? route.app?.app : undefined;
	const path = hasWindow && !narrow ? homePath([BESIDE, ChatApp], WindowApp) : homeChatPath();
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
