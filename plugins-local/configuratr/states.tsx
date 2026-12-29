// The outer page states: not read yet, not readable, stale-read notice, and offline/empty states.

import { Button, EmptyState, Notice } from "@earendil-works/elanor-react";
import { type Held, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { messages } from "./messages.ts";
import type { AgentSetup, Failure } from "./own.ts";
import styles from "./setup-view.module.css";

/** The setup hold used by outer loading, failure, and stale banners. */
type SetupHold = Held<typeof AgentSetup, readonly ["read", "readAt", "accounts"]>;

/** A reading that never came: under way, or why not. */
export function NotRead({
	held,
	read,
	reading,
}: {
	readonly held: SetupHold;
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

/** Warning banner shown above the matrix when the latest refresh failed and older data stays on screen. */
export function StaleNotice({
	held,
	at,
	failure,
}: {
	readonly held: SetupHold;
	readonly at: number;
	readonly failure: Failure;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	return (
		<Notice.Root data-setup-stale="" semantic="warning">
			<Notice.Icon />
			<Notice.Title>
				{t("stale", at)} {t("failure", failure.why, failure.detail)}
			</Notice.Title>
			<Notice.Actions>
				<Notice.Action
					data-setup-retry=""
					disabled={action.pending}
					onClick={() => action.run((ctx) => held.plain.refresh(ctx))}
				>
					{t("retry")}
				</Notice.Action>
			</Notice.Actions>
		</Notice.Root>
	);
}

/** Warning banner shown above the kept matrix while the connection to Pi is lost. */
export function OfflineNotice() {
	const { t } = useMessages(messages);
	return (
		<Notice.Root data-setup-offline="" semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t("pageOffline")}</Notice.Title>
		</Notice.Root>
	);
}

/** Notice shown above the kept matrix while the first read after a reconnect or unfold runs. */
export function ReadingNotice() {
	const { t } = useMessages(messages);
	return (
		<Notice.Root active data-setup-reading="" semantic="information">
			<Notice.Icon />
			<Notice.Title>{t("reading")}</Notice.Title>
		</Notice.Root>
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
		<div className={styles.empty} data-tenant-card="">
			<EmptyState.Root data-setup-empty="" data-tenant-empty="">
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
