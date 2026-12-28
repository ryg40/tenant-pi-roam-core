// The states that both lists share: not read yet, not readable, when it was read, and no rows.

import { Button, EmptyState, IconButton, Notice } from "@earendil-works/elanor-react";
import { type Held, RefreshIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./artifacts-view.module.css";
import { messages } from "./messages.ts";
import type { Failure, StoredPages, WalkrSessions } from "./own.ts";

/** Either list, held. */
type Readable = Held<typeof StoredPages | typeof WalkrSessions, readonly ["list"]>;

/** A list that was never read: under way, or why not. */
export function NotRead({
	held,
	list,
}: {
	readonly held: Readable;
	readonly list: { readonly kind: "reading" } | { readonly kind: "failed"; readonly failure: Failure };
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (list.kind === "reading") return <Empty title={t("reading")} />;
	return (
		<Empty
			action={
				<Button
					data-artifacts-retry=""
					disabled={action.pending}
					onClick={() => action.run((ctx) => held.plain.refresh(ctx))}
				>
					{t("retry")}
				</Button>
			}
			title={t("notRead")}
		>
			{t("failure", list.failure.why, list.failure.detail)}
		</Empty>
	);
}

/** A warning over an old list whose last read failed: what the list is, why, and the way to read it again. */
export function Stale({
	held,
	what,
	failure,
}: {
	readonly held: Readable;
	readonly what: string;
	readonly failure: Failure;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	return (
		<Notice.Root data-artifacts-stale="" semantic="warning">
			<Notice.Icon />
			<Notice.Title>
				{what} {t("failure", failure.why, failure.detail)}
			</Notice.Title>
			<Notice.Actions>
				<Notice.Action
					data-artifacts-retry=""
					disabled={action.pending}
					onClick={() => action.run((ctx) => held.plain.refresh(ctx))}
				>
					{t("retry")}
				</Notice.Action>
			</Notice.Actions>
		</Notice.Root>
	);
}

/** When the sessions that show were read, and the way to read them again; a warning when the last read failed. */
export function ReadAt({
	held,
	list,
}: {
	readonly held: Held<typeof WalkrSessions, readonly ["list"]>;
	readonly list: { readonly at: number; readonly failure: Failure | null };
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (list.failure !== null) return <Stale failure={list.failure} held={held} what={t("stale", list.at)} />;
	return (
		<div className={styles.readAt}>
			{t("readAt", list.at)}
			<IconButton
				aria-label={t("refresh")}
				data-artifacts-refresh=""
				density="compact"
				disabled={action.pending}
				hierarchy="tertiary"
				onClick={() => action.run((ctx) => held.plain.refresh(ctx))}
			>
				<RefreshIcon />
			</IconButton>
		</div>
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
		<div className={styles.empty}>
			<EmptyState.Root data-artifacts-empty="">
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
