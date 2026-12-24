// The owner's link to the Quota page in the title bar, with the worst state as a word. Its id ends in `.alarm` while a
// subscription is low or exhausted: `tenant.bar` keeps such an entry in the bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { homePath, MonitoringIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { QuotaApp, useOnline, useOwner, useQuota } from "./hold.ts";
import { messages } from "./messages.ts";
import { quotaPlugin } from "./plugin.ts";
import styles from "./quota.module.css";

const PAGE = homePath([], QuotaApp);

/** The link; nothing for a person who is not an owner. */
export function QuotaLink() {
	const owner = useOwner();
	const quota = useQuota(["worst", "rows"]);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	if (!owner) return null;
	const { worst, rows } = quota.kind === "ready" && online ? quota.held.data : { worst: null, rows: null };
	const levels = (rows ?? []).flatMap(({ windows }) => windows.map(({ level }) => level));
	// Not from `worst`: the error of one account comes before the low state of another one there.
	const alarm = (["exhausted", "low"] as const).find((level) => levels.includes(level));
	const word = alarm ?? worst;
	return (
		<TitleBarItem id={quotaPlugin.id(alarm === undefined ? "open" : "alarm")}>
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
