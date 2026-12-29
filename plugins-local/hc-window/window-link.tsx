// The owner's ways to the window: the link in the title bar, which leads to Home while the window shows where it is
// the first page (`first-look.ts`), and where "Coding" on Home and the start of Pi Roam lead.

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

/**
 * Where Coding on Home leads, and `/` after the first run where the start app is set: the window for an owner;
 * for each other person the coding app and Home stay. Draws nothing.
 */
export function CodingWay({ onPath }: HomeCodingProps) {
	const owner = useOwner();
	useLayoutEffect(() => onPath(owner ? PAGE : null), [onPath, owner]);
	return null;
}
