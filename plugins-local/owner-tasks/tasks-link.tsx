// The owner's link to the tasks in the title bar, with their count. Its id ends in `.alarm` while a task is open:
// `tenant.bar` keeps such an entry in the bar.

import { ButtonLink } from "@earendil-works/elanor-react";
import { homePath, InboxIcon, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useEffect } from "react";
import { answerWorker } from "./device.ts";
import { TasksApp, useOnline, useOwner, useTasks } from "./hold.ts";
import { messages } from "./messages.ts";
import { ownerTasksPlugin } from "./plugin.ts";
import styles from "./tasks.module.css";

const PAGE = homePath([], TasksApp);

/** The link; nothing for a person who is not an owner. */
export function TasksLink() {
	const owner = useOwner();
	const tasks = useTasks(["open"]);
	const online = useOnline();
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	// Here, because this link is on each page.
	useEffect(answerWorker, []);
	if (!owner) return null;
	const count = tasks.kind === "ready" && online ? (tasks.held.data.open ?? 0) : 0;
	return (
		<TitleBarItem id={ownerTasksPlugin.id(count > 0 ? "alarm" : "open")}>
			<ButtonLink
				aria-label={count > 0 ? t("openCount", count) : t("open")}
				data-owner-tasks-link={count}
				hierarchy="tertiary"
				href={linkHref(PAGE)}
				iconStart={<InboxIcon />}
			>
				<span className={styles.linkName}>{t("title")}</span>
				{count > 0 ? <span className={styles.count}>{t("count", count)}</span> : null}
			</ButtonLink>
		</TitleBarItem>
	);
}
