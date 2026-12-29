// What stands in the place of something that is not there, and the mark of something old.

import { EmptyState, Notice } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./docsite.module.css";
import { type Followed, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";

/** A state with nothing to show. */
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
		<div className={styles.empty} data-tenant-card="">
			<EmptyState.Root data-docsite-empty="" data-tenant-empty="">
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={2}>{title}</EmptyState.Title>
						{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
					</EmptyState.Copy>
					{action}
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** Something that the reader must know. */
export function Warning({ children }: { readonly children: ReactNode }) {
	return (
		<Notice.Root semantic="warning">
			<Notice.Icon />
			<Notice.Title>{children}</Notice.Title>
		</Notice.Root>
	);
}

/** What `followed` read, drawn by `children`, under a warning when it is old; else why there is nothing. */
export function Read<T>({
	followed: { read, problem },
	children,
}: {
	readonly followed: Followed<T>;
	readonly children: (value: T) => ReactNode;
}) {
	const online = useOnline();
	const { t } = useMessages(messages);
	const reason = problem === undefined ? "" : typeof problem === "string" ? problem : t("why", problem.why);
	if (read === undefined) {
		if (!online) return <Empty title={t("offline")} />;
		return problem === undefined ? <Empty title={t("reading")} /> : <Empty title={t("notRead")}>{reason}</Empty>;
	}
	return (
		<>
			{online && problem === undefined ? null : (
				<Warning>
					{online ? reason : t("offline")} {t("old")}
				</Warning>
			)}
			{children(read)}
		</>
	);
}
