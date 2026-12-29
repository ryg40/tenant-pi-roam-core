// What stands in the place of something that is not there, and the mark of something old.

import { EmptyState, Notice } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { type Followed, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";

/** A state without rows. */
export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-tenant-empty="" data-worktrees-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/** Something the reader must know. */
export function Warning({ children }: { readonly children: ReactNode }) {
	return (
		<Notice.Root semantic="warning">
			<Notice.Icon />
			<Notice.Title>{children}</Notice.Title>
		</Notice.Root>
	);
}

/** An order that got no answer: the owner asks again, or leaves it. */
export function NoAnswer({ onAgain, onLeave }: { readonly onAgain: () => void; readonly onLeave: () => void }) {
	const { t } = useMessages(messages);
	return (
		<Notice.Root data-worktrees-no-answer="" semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t("noAnswer")}</Notice.Title>
			<Notice.Actions>
				<Notice.Action onClick={onAgain}>{t("askAgain")}</Notice.Action>
				<Notice.Action onClick={onLeave}>{t("leave")}</Notice.Action>
			</Notice.Actions>
		</Notice.Root>
	);
}

/** What `followed` read, drawn by `children`, under a warning when it is old; else why there is nothing. */
export function Shown<T>({
	followed: { read, problem },
	children,
}: {
	readonly followed: Followed<T>;
	readonly children: (value: T) => ReactNode;
}) {
	const online = useOnline();
	const { t } = useMessages(messages);
	const why = online ? problem : t("pageOffline");
	if (read === undefined) return <Empty title={why ?? t("reading")} />;
	return (
		<>
			{why === undefined ? null : (
				<div data-worktrees-old="">
					<Warning>
						{t("old", read.at)} {why}
					</Warning>
				</div>
			)}
			{children(read.value)}
		</>
	);
}
