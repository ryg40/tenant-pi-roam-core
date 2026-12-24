// The states that both readings share: not read yet, not readable, when it was read, and nothing to show.

import { Button, EmptyState, IconButton, Notice } from "@earendil-works/elanor-react";
import { type Held, RefreshIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { messages } from "./messages.ts";
import type { AgentSetup, Failure, KitModules } from "./own.ts";
import styles from "./setup-view.module.css";

/** Either reading, held. */
type Readable = Held<typeof AgentSetup | typeof KitModules, readonly ["read"]>;

/** The setup, held. */
export type SetupHeld = Held<typeof AgentSetup, readonly ["read"]>;

/** A reading that never came: under way, or why not. */
export function NotRead({
	held,
	read,
	reading,
}: {
	readonly held: Readable;
	/** What shows while the first read is out. */
	readonly reading: string;
	readonly read: { readonly kind: "reading" } | { readonly kind: "failed"; readonly failure: Failure };
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (read.kind === "reading") return <Empty title={reading} />;
	return (
		<Empty
			action={
				<Button
					data-setup-retry=""
					disabled={action.pending}
					onClick={() => action.run((ctx) => held.plain.refresh(ctx))}
				>
					{t("retry")}
				</Button>
			}
			title={t("notRead")}
		>
			{t("failure", read.failure.why, read.failure.detail)}
		</Empty>
	);
}

/** When what shows was read, and the way to read it again; a warning when the last read failed. */
export function ReadAt({
	held,
	read,
}: {
	readonly held: Readable;
	readonly read: { readonly at: number; readonly failure: Failure | null };
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const again = () => action.run((ctx) => held.plain.refresh(ctx));
	if (read.failure !== null)
		return (
			<Notice.Root data-setup-stale="" semantic="warning">
				<Notice.Icon />
				<Notice.Title>
					{t("stale", read.at)} {t("failure", read.failure.why, read.failure.detail)}
				</Notice.Title>
				<Notice.Actions>
					<Notice.Action data-setup-retry="" disabled={action.pending} onClick={again}>
						{t("retry")}
					</Notice.Action>
				</Notice.Actions>
			</Notice.Root>
		);
	return (
		<div className={styles.readAt}>
			{t("readAt", read.at)}
			<IconButton
				aria-label={t("refresh")}
				data-setup-refresh=""
				density="compact"
				disabled={action.pending}
				hierarchy="tertiary"
				onClick={again}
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
		<EmptyState.Root className={styles.empty} data-setup-empty="">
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
