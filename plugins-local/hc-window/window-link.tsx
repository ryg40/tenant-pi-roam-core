// The owner's link to the window in the title bar. In Core, Home and the window link to each other.

import { ButtonLink } from "@earendil-works/elanor-react";
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import { HomeIcon, homePath, useLinkHref, useMessages, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import type { HomeCodingProps } from "@earendil-works/pi-roam/v1/web/home";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useLayoutEffect } from "react";
import { IS_FIRST_PAGE } from "./first-look.ts";
import { useOwner, WindowApp, windowPath } from "./hold.ts";
import { messages } from "./messages.ts";
import { hcWindowPlugin } from "./plugin.ts";
import styles from "./window-link.module.css";

const PAGE = windowPath();

// By its name: `/` leads an owner to the window.
const HOME = homePath([], HomeApp);

/** The link, on Home with its name where the window is the first page; nothing for a person who is not an owner. */
export function WindowLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const route = useRoute();
	if (!owner) return null;
	const app = IS_FIRST_PAGE && route.kind === "home" ? route.app?.app : undefined;
	const isHere = app === WindowApp;
	const name = t(isHere ? "home" : "open");
	return (
		<TitleBarItem id={hcWindowPlugin.id("open")}>
			<ButtonLink
				aria-label={name}
				data-hc-window-link=""
				hierarchy="tertiary"
				href={linkHref(isHere ? HOME : PAGE)}
				iconStart={isHere ? <HomeIcon /> : <ViewColumn2Icon />}
			>
				<span className={app === HomeApp ? undefined : styles.name}>{isHere ? name : t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}

/** Only in Core do Coding on Home and the start app lead an owner to the window. */
export function CodingWay({ onPath }: HomeCodingProps) {
	const opensWindow = useOwner();
	useLayoutEffect(() => onPath(opensWindow ? PAGE : null), [onPath, opensWindow]);
	return null;
}
