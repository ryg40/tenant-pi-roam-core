// The button "Open in the browser": this page on servr's own address, outside of Pi. It is a plain link, so the apps for
// the desktop give it to the browser of the system. It stands at the top right: in a row of its own over a page that is
// alone, and in the head of the panel of `tenant.hc-window` there. Without an address of servr there is no button.
// Every plugin with a page of servr has this same file: change all of them together.

import { ButtonLink } from "@earendil-works/elanor-react";
import type { ViewId } from "@earendil-works/pi-roam/v1";
import { namedContext, PublicIcon, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useContext } from "react";
import { createPortal } from "react-dom";
import { messages } from "./messages.ts";
import { ServrAddress } from "./own.ts";
import styles from "./pop-out.module.css";

/**
 * The place for a page's own button in the head of the panel that shows it (`head-place.ts` of `tenant.hc-window`).
 * `undefined`: the page is in no such panel. `null`: the panel has not drawn it yet.
 */
const HeadPlace = namedContext<HTMLElement | null | undefined>("tenant.hc-window.head-place", undefined);

const ORIGIN = ["origin"] as const;

/** The button for the page of `app`, which is at `path` on servr; nothing in a pane of the window of terminals. */
export function PopOut({ app, path }: { readonly app: ViewId; readonly path: string }) {
	const place = useContext(HeadPlace);
	const route = useRoute();
	if (place !== undefined) return place === null ? null : createPortal(<PopOutLink path={path} />, place);
	if (route.kind !== "home" || route.app?.app !== app) return null;
	return (
		<div className={styles.row} data-tenant-page="">
			<PopOutLink path={path} />
		</div>
	);
}

/** The link alone, for a head that the plugin draws itself. */
export function PopOutLink({ path }: { readonly path: string }) {
	const hold = useHeld(ServrAddress, {}, ORIGIN);
	const { t } = useMessages(messages);
	const origin = hold.kind === "ready" ? hold.held.data.origin : null;
	if (origin === null) return null;
	return (
		<ButtonLink
			className={styles.link}
			density="compact"
			hierarchy="tertiary"
			href={`${origin}${path}`}
			iconStart={<PublicIcon />}
			rel="noopener noreferrer"
			target="_blank"
			title={t("openInBrowser")}
		>
			<span className={styles.name}>{t("openInBrowser")}</span>
		</ButtonLink>
	);
}
