// The states that both lists share: not read yet, not readable, when it was read, and no rows.

import { Button, EmptyState, IconButton, Notice } from "@earendil-works/elanor-react";
import { ErrorLine, type Held, RefreshIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./artifacts-view.module.css";
import { messages } from "./messages.ts";
import type { Failure, StoredPages, WalkrSessions } from "./own.ts";

/** Either list desk, tagged so Retry calls the right refresh signature without inspecting the object. */
export type RefreshTarget =
	| { readonly kind: "pages"; readonly held: Held<typeof StoredPages, readonly "summary"[]> }
	| { readonly kind: "walkr"; readonly held: Held<typeof WalkrSessions, readonly ["list"]> };

function useRefresh(target: RefreshTarget) {
	const pagesAction = useAction(target.kind === "pages" ? target.held : undefined);
	const walkrAction = useAction(target.kind === "walkr" ? target.held : undefined);
	if (target.kind === "pages") {
		return {
			pending: pagesAction.pending,
			run: () => pagesAction.run((ctx) => target.held.plain.refresh(ctx)),
		};
	}
	return {
		pending: walkrAction.pending,
		run: () => walkrAction.run((ctx) => target.held.plain.refresh(ctx)),
	};
}

/** A list that was never read: under way, or why not. */
export function NotRead({
	target,
	list,
}: {
	readonly target: RefreshTarget;
	readonly list: { readonly kind: "reading" } | { readonly kind: "failed"; readonly failure: Failure };
}) {
	const { t } = useMessages(messages);
	const refresh = useRefresh(target);
	if (list.kind === "reading") return <Empty title={t("reading")} />;
	return (
		<Empty
			action={
				<Button data-artifacts-retry="" disabled={refresh.pending} onClick={refresh.run}>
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
	target,
	what,
	failure,
}: {
	readonly target: RefreshTarget;
	readonly what: string;
	readonly failure: Failure;
}) {
	const { t } = useMessages(messages);
	const refresh = useRefresh(target);
	return (
		<Notice.Root data-artifacts-stale="" semantic="warning">
			<Notice.Icon />
			<Notice.Title>
				{what} {t("failure", failure.why, failure.detail)}
			</Notice.Title>
			<Notice.Actions>
				<Notice.Action data-artifacts-retry="" disabled={refresh.pending} onClick={refresh.run}>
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
	if (list.failure !== null) {
		return <Stale failure={list.failure} target={{ kind: "walkr", held }} what={t("stale", list.at)} />;
	}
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

/** A failure that leaves its place without content. */
export function Failed({ text }: { readonly text: string }) {
	return (
		<div data-semantic="negative" data-tenant-notice="">
			<ErrorLine text={text} />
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
		<div className={styles.empty} data-tenant-card="">
			<EmptyState.Root data-artifacts-empty="" data-tenant-empty="">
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
