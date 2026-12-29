// The states that the page and the panel share: nothing to show, a failure, and how the server and the list are.

import { Button, EmptyState, IconButton, Notice } from "@earendil-works/elanor-react";
import { RefreshIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { HeldMemories } from "./ask.ts";
import styles from "./memory.module.css";
import { messages } from "./messages.ts";
import type { Catalogue, ServerState } from "./own.ts";

/** A state without content. */
export function Empty({
	title,
	children,
	onRetry,
	pending = false,
}: {
	readonly title: string;
	readonly children?: ReactNode;
	readonly onRetry?: () => void;
	readonly pending?: boolean;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.empty} data-tenant-card="">
			<EmptyState.Root data-memory-empty="" data-tenant-empty="">
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={2}>{title}</EmptyState.Title>
						{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
					</EmptyState.Copy>
					{onRetry === undefined ? null : (
						<Button data-memory-retry="" disabled={pending} onClick={onRetry}>
							{t("retry")}
						</Button>
					)}
				</EmptyState.Body>
			</EmptyState.Root>
		</div>
	);
}

/** A catalogue that was never read: not asked for (Pi started again below an open page), under way, or why not. */
export function NotRead({
	held,
	catalogue,
}: {
	readonly held: HeldMemories;
	readonly catalogue: Exclude<Catalogue, { readonly kind: "read" }>;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (catalogue.kind === "reading") return <Empty title={t("reading")} />;
	return (
		<Empty
			onRetry={() => void action.run((ctx) => held.plain.refresh(ctx))}
			pending={action.pending}
			title={t(catalogue.kind === "unread" ? "unread" : "notRead")}
		>
			{catalogue.kind === "unread" ? undefined : t("failure", catalogue.failure)}
		</Empty>
	);
}

/** Warnings about the list that shows: it is an old one, or not the whole. */
export function ListNotices({ catalogue }: { readonly catalogue: Extract<Catalogue, { readonly kind: "read" }> }) {
	const { t } = useMessages(messages);
	const warnings = [
		...(catalogue.failure === null ? [] : [`${t("stale", catalogue.at)} ${t("failure", catalogue.failure)}`]),
		...(catalogue.partial ? [t("partial")] : []),
	];
	return warnings.map((warning) => (
		<Notice.Root data-memory-warning="" key={warning} semantic="warning">
			<Notice.Icon />
			<Notice.Title>{warning}</Notice.Title>
		</Notice.Root>
	));
}

/** The server: whether it answers, its version, the user, when that was read, and the last error. */
export function ServerLine({ held, server }: { readonly held: HeldMemories; readonly server: ServerState }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (server.at === null) return null;
	const facts = [
		server.host === null ? t("noServer") : t(server.reachable ? "reachable" : "unreachable", server.host),
		...(server.version === null ? [] : [t("version", server.version)]),
		...(server.user === null ? [] : [t("user", server.user)]),
		t("checkedAt", server.at),
	];
	return (
		<div className={styles.server} data-memory-server={server.reachable ? "reachable" : "unreachable"}>
			{facts.map((fact) => (
				<span key={fact}>{fact}</span>
			))}
			<IconButton
				aria-label={t("refresh")}
				data-memory-refresh=""
				density="compact"
				disabled={action.pending}
				hierarchy="tertiary"
				onClick={() => void action.run((ctx) => held.plain.refresh(ctx))}
			>
				<RefreshIcon />
			</IconButton>
			{server.notReady.length === 0 ? null : (
				<strong className={styles.wide}>{t("notReady", server.notReady.join(", "))}</strong>
			)}
			{server.lastError === null ? null : (
				<span className={styles.wide} data-memory-last-error="">
					{t("lastError", server.lastError.at, server.lastError.why)}
				</span>
			)}
		</div>
	);
}
