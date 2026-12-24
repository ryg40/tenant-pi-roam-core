// The page side: the page of the memories, the owner's link to it in the title bar, and the panel beside a session.

import { ButtonLink } from "@earendil-works/elanor-react";
import { contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, NeurologyIcon, pageHold, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { type SessionPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { EVERY, MemoryApp, pathTo, shownRoute, useOwner } from "./hold.ts";
import { MemoryView } from "./memory-view.tsx";
import { messages } from "./messages.ts";
import { memoryPlugin } from "./plugin.ts";
import { SessionMemory, SessionMemoryPane } from "./session-panel.tsx";
import styles from "./web.module.css";

export default defineFacet((host, self) => {
	// Not listed: a listed app shows for everyone, and this one is for owners. They get the link in the title bar.
	appView(self, {
		id: MemoryApp,
		title: messages.message("title"),
		icon: NeurologyIcon,
		component: MemoryView,
		route: shownRoute,
		listed: false,
	});
	contribute(host, memoryPlugin.id("panel-entry"), (own) => {
		// The panel is in the "+" menu of a session, which is for everyone: the entry is there only for an owner.
		const panel = own.writable<readonly SessionPart[]>([]);
		own.contribute(SessionParts, panel);
		const offer = (owner: boolean) => panel.set(owner ? [PANEL] : []);
		pageHold(own, () => <MemoryLink onOwner={offer} />);
	});
	self.contribute(Translations, messages.translations);
});

const PANEL = sidePart({
	token: SessionMemoryPane,
	title: messages.message("title"),
	icon: NeurologyIcon,
	component: SessionMemory,
});

/** The link; nothing for a person who is not an owner. Tells `onOwner` whether the person is one. */
function MemoryLink({ onOwner }: { readonly onOwner: (owner: boolean) => void }) {
	const owner = useOwner();
	useEffect(() => onOwner(owner), [owner, onOwner]);
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	return (
		<TitleBarItem id={memoryPlugin.id("open")}>
			<ButtonLink
				aria-label={t("title")}
				data-memory-link=""
				hierarchy="tertiary"
				href={linkHref(pathTo(EVERY))}
				iconStart={<NeurologyIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
