// Holds the to-dos for what the page or the panel shows, with the states in which there is nothing to show.

import { EmptyState } from "@earendil-works/elanor-react";
import { ErrorLine, NotAvailable, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { type HeldTodos, useOnline, useOwner, useTodos } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./todos.module.css";

const TODOS = ["todos"] as const;

/**
 * `children` with the to-dos held, for an owner. A lost connection hides them, since they are old then, and keeps them
 * mounted: a text that is typed and not sent stays.
 */
export function WithTodos({
	onPage = false,
	children,
}: {
	/** On the page, which has the marks of the page forms; else in the panel beside a session. */
	readonly onPage?: boolean;
	readonly children: (held: HeldTodos) => ReactNode;
}) {
	const me = useMe();
	const owner = useOwner();
	const online = useOnline();
	const hold = useTodos(TODOS);
	const { t } = useMessages(messages);
	if (me === undefined) return null;
	if (!owner || hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	return (
		<>
			{online ? null : (
				<EmptyState.Root data-tenant-empty={onPage ? "" : undefined} data-todos-offline="">
					<EmptyState.Body>
						<EmptyState.Title level={2}>{t("offline")}</EmptyState.Title>
					</EmptyState.Body>
				</EmptyState.Root>
			)}
			{hold.kind === "loading" ? null : (
				<div className={online ? styles.held : undefined} hidden={!online}>
					{children(hold.held)}
				</div>
			)}
		</>
	);
}
