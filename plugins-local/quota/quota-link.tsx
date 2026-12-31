// The owner's link to the Quota page in the title bar, with the worst state as a word. Its id ends in `.alarm` while a
// subscription is low or exhausted: `tenant.bar` keeps such an entry in the bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { homePath, MonitoringIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { QuotaApp, useOnline, useOwner, useQuota } from "./hold.ts";
import { messages } from "./messages.ts";
import { quotaPlugin } from "./plugin.ts";
import styles from "./quota.module.css";
import { usePageEntry } from "./use-page-entry.ts";

const PAGE = homePath([], QuotaApp);

const PAGES = [QuotaApp];

/** The link; nothing for a person who is not an owner, or without a reading. */
export function QuotaLink() {
	return usePageEntry(useOwner(), PAGES) ? <OwnerLink /> : null;
}

/** The link itself: only this part holds the rows, so without a reading the server reads no account. */
function OwnerLink() {
	const quota = useQuota(["worst", "alarm"]);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const { worst, alarm } = quota.kind === "ready" && online ? quota.held.data : { worst: null, alarm: null };
	const word = alarm ?? worst;
	return (
		<TitleBarItem id={quotaPlugin.id(alarm === null ? "open" : "alarm")}>
			<ButtonLink
				aria-label={word === null ? t("open") : t("openState", t(word))}
				data-quota-link={word ?? ""}
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<MonitoringIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
				{word === null || word === "normal" ? null : (
					<span className={styles.state} data-quota-state={word}>
						{t(word)}
					</span>
				)}
			</ButtonLink>
		</TitleBarItem>
	);
}
