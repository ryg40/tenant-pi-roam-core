// The current list, or why there is none: what is not current is not shown, and nothing can be sent on it.

import { EmptyState } from "@earendil-works/elanor-react";
import { ErrorLine, NotAvailable, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { LiveBoard } from "./board.ts";
import { type HeldStart, useOnline, useOwner } from "./hold.ts";
import { messages } from "./messages.ts";
import { HcStart } from "./own.ts";

const BOARD = ["board"] as const;

/** The list as it is now. `none`: why there is no current one. */
export type BoardNow =
	| { readonly kind: "live"; readonly held: HeldStart; readonly board: LiveBoard }
	| { readonly kind: "reading" }
	| { readonly kind: "none"; readonly why: ReactNode };

/** `children` with the list while it is current, else the reason. */
export function WithBoard({ children }: { readonly children: (held: HeldStart, board: LiveBoard) => ReactNode }) {
	const now = useBoard();
	const { t } = useMessages(messages);
	switch (now.kind) {
		case "live":
			return children(now.held, now.board);
		case "reading":
			return <Empty title={t("reading")} />;
		case "none":
			return now.why;
	}
}

/** The list, read only while the component needs it. */
export function useBoard(read = true): BoardNow {
	const start = useHeld(HcStart, useOwner() && read ? {} : undefined, BOARD);
	const online = useOnline();
	const { t } = useMessages(messages);
	if (!online) return { kind: "none", why: <Empty title={t("pageOffline")} /> };
	switch (start.kind) {
		case "loading":
			return { kind: "reading" };
		case "failed":
			return { kind: "none", why: <ErrorLine text={start.error} /> };
		case "unavailable":
			return { kind: "none", why: <NotAvailable /> };
		case "ready": {
			const { board } = start.held.data;
			if (board.kind === "reading") return { kind: "reading" };
			if (board.kind === "lost") return { kind: "none", why: <Empty title={t("lost")}>{t(board.why)}</Empty> };
			return { kind: "live", held: start.held, board };
		}
	}
}

/** A state without rows. */
export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-hc-start-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
