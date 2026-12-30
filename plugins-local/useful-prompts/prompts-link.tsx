// The owner's link to the page in the title bar, and the command that opens the search from a page without it.

import { ButtonLink } from "@earendil-works/elanor-react";
import { navigate, SearchIcon, useCommand, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { FindPrompt } from "./commands.ts";
import { PAGE, useOwner } from "./hold.ts";
import styles from "./link.module.css";
import { messages } from "./messages.ts";
import { usefulPromptsPlugin } from "./plugin.ts";

/** The link; nothing for a person who is not an owner. */
export function PromptsLink() {
	const owner = useOwner();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	// The block of the rail and the page handle it themselves while they show: they are nearer to the focus.
	useCommand(FindPrompt, owner ? () => navigate(PAGE) : undefined);
	if (!owner) return null;
	return (
		<TitleBarItem id={usefulPromptsPlugin.id("open")}>
			<ButtonLink
				aria-label={t("open")}
				data-prompts-link=""
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<SearchIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
			</ButtonLink>
		</TitleBarItem>
	);
}
