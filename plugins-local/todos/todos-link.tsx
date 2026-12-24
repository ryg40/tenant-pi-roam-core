// The owner's link to the to-dos in the title bar, with the count of the late ones.

import { ButtonLink } from "@earendil-works/elanor-react";
import { TaskAltIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { pathTo, useOnline, useToday, useTodos } from "./hold.ts";
import { messages } from "./messages.ts";
import { todosPlugin } from "./plugin.ts";
import styles from "./todos-link.module.css";

const DUES = ["dues"] as const;

/** The link, for an owner. */
export function TodosLink() {
	const hold = useTodos(DUES);
	const online = useOnline();
	const today = useToday();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	const late = hold.kind === "ready" && online ? hold.held.data.dues.filter((due) => due < today).length : 0;
	return (
		// The bar's owner can place an entry by its id: one with a late to-do has another id.
		<TitleBarItem id={todosPlugin.id(late > 0 ? "alarm" : "open")}>
			<ButtonLink
				aria-label={late > 0 ? t("openLate", late) : t("open")}
				data-todos-link={late}
				hierarchy="tertiary"
				href={linkHref(pathTo(null))}
				iconStart={<TaskAltIcon />}
			>
				<span className={styles.name}>{t("title")}</span>
				{late > 0 ? <span className={styles.count}>{t("count", late)}</span> : null}
			</ButtonLink>
		</TitleBarItem>
	);
}
