// What both pages share around their content: not read yet, not readable, how old it is, and the small facts of a row.

import { Button, Chip, EmptyState, IconButton, Notice } from "@earendil-works/elanor-react";
import { type Held, RefreshIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { useNow } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./states.module.css";
import type { ReadState, TravelrOverview, TravelrPart } from "./travelr-own.ts";
import type { WalkrSession, WalkrSessions } from "./walkr-own.ts";

/** Any of the objects that a page reads, held. */
export type Readable =
	| Held<typeof TravelrOverview, readonly ["read"]>
	| Held<typeof TravelrPart, readonly ["read"]>
	| Held<typeof WalkrSessions, readonly ["read"]>
	| Held<typeof WalkrSession, readonly ["read"]>;

/** Something that was never read: under way, or why not and a way to try again. */
export function NotRead({ held, read }: { readonly held: Readable; readonly read: ReadState }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (read.kind !== "failed") return <Empty title={t("reading")} />;
	return (
		<Empty
			action={
				<Button
					data-servr-retry=""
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
export function ReadAt({ held, read }: { readonly held: Readable; readonly read: ReadState }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	if (read.kind !== "read") return null;
	const again = () => action.run((ctx) => held.plain.refresh(ctx));
	if (read.failure !== null)
		return (
			<Notice.Root data-servr-old="" semantic="warning">
				<Notice.Icon />
				<Notice.Title>
					{t("old", read.at)} {t("failure", read.failure.why, read.failure.detail)}
				</Notice.Title>
				<Notice.Actions>
					<Notice.Action data-servr-retry="" disabled={action.pending} onClick={again}>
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
				data-servr-refresh=""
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

/** A state without content. */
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
		<EmptyState.Root className={styles.empty} data-servr-empty="">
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

/** A warning in the page. */
export function Warning({ children }: { readonly children: ReactNode }) {
	return (
		<Notice.Root data-servr-warning="" semantic="warning">
			<Notice.Icon />
			<Notice.Title>{children}</Notice.Title>
		</Notice.Root>
	);
}

/** One short word of state. */
export function Tag({
	children,
	semantic,
}: {
	readonly children: string;
	readonly semantic?: "positive" | "warning" | "negative";
}) {
	return (
		<Chip.Root className={styles.tag} density="compact" semantic={semantic ?? "neutral"} variant="soft">
			<Chip.Label>{children}</Chip.Label>
		</Chip.Root>
	);
}

/** How long ago `at` was, with the whole time behind it. */
export function Age({ at }: { readonly at: number | null }) {
	const { t } = useMessages(messages);
	const now = useNow();
	if (at === null) return <span>{t("noTime")}</span>;
	return (
		<time dateTime={new Date(at).toISOString()} title={t("time", at)}>
			{t("ago", Math.max(0, now - at))}
		</time>
	);
}
