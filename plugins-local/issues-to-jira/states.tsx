// The states that the parts of the page share: nothing to show, not read yet, not readable, and old.

import { Button, EmptyState, IconButton, Notice } from "@earendil-works/elanor-react";
import { RefreshIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { type Reading, useOnline } from "./hold.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";

/** What was read, drawn by `children`, below the time of it; a warning when it is old. */
export function Read<T>({
	reading,
	children,
}: {
	readonly reading: Reading<T>;
	readonly children: (value: T) => ReactNode;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const { last, error, pending, again } = reading;
	if (last === undefined) {
		if (!online) return <Empty title={t("offline")} />;
		if (error === undefined) return <Empty title={t("reading")} />;
		return (
			<Empty
				action={
					<Button data-jira-retry="" disabled={pending} onClick={again}>
						{t("retry")}
					</Button>
				}
				title={error}
			/>
		);
	}
	return (
		<>
			{error === undefined ? (
				<div className={styles.readAt}>
					{t("readAt", last.at)}
					<IconButton
						aria-label={t("refresh")}
						data-jira-refresh=""
						density="compact"
						disabled={pending || !online}
						hierarchy="tertiary"
						onClick={again}
					>
						<RefreshIcon />
					</IconButton>
				</div>
			) : (
				<Notice.Root data-jira-stale="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>{`${t("stale", last.at)} ${error}`}</Notice.Title>
					<Notice.Actions>
						<Notice.Action data-jira-retry="" disabled={pending} onClick={again}>
							{t("retry")}
						</Notice.Action>
					</Notice.Actions>
				</Notice.Root>
			)}
			{children(last.value)}
		</>
	);
}

/** A state without rows. */
export function Empty({
	title,
	children,
	action,
}: {
	readonly title: string;
	readonly children?: ReactNode;
	readonly action?: ReactNode;
}) {
	return (
		<EmptyState.Root className={styles.empty} data-jira-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
				{action}
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
