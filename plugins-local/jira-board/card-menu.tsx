// Lazily mounted card menu ("…", `m`, context menu) with Open, Move to, Copy key, and Open in Jira.

import { Menu, OpenInNewIcon, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { safeHref } from "./blocks-view.tsx";
import styles from "./board.module.css";
import { allowedColumnsFor } from "./board-logic.ts";
import { useTicket } from "./hold.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { Board, Ticket } from "./own.ts";

/** Where the card menu is anchored: either a DOM element (`…` button) or a pointer context-menu point. */
export type CardMenuAnchor = HTMLElement | { readonly x: number; readonly y: number };

/** State of the one currently open card menu on the board. */
export type CardMenuState = {
	readonly key: string;
	readonly columnId: string;
	/** The status that the card had when the menu opened. */
	readonly seen: string;
	readonly anchor: CardMenuAnchor;
};

/** Props of the lazily mounted card menu. */
export type CardMenuProps = {
	readonly board: Board;
	readonly ticket: Ticket;
	readonly columnId: string;
	readonly seen: string;
	readonly anchor: CardMenuAnchor;
	readonly onOpen: (key: string) => void;
	readonly onMoveTo: (key: string, columnId: string, seen: string) => void;
	/** Tells whether the browser took the key. */
	readonly onCopied: (key: string, done: boolean) => void;
	readonly onClose: () => void;
};

/** Renders the card action menu anchored to its button or context-menu coordinates. */
export function CardMenu({
	board,
	ticket,
	columnId,
	seen,
	anchor,
	onOpen,
	onMoveTo,
	onCopied,
	onClose,
}: CardMenuProps) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const ticketHold = useTicket(board.id, ticket.key);
	const openedRef = useRef(false);
	const closingByActionRef = useRef(false);
	const { onOpenChange } = popup;

	useLayoutEffect(() => {
		if (!openedRef.current) onOpenChange(true);
	}, [onOpenChange]);

	useEffect(() => {
		if (popup.open) {
			openedRef.current = true;
			return;
		}
		if (openedRef.current) onClose();
	}, [popup.open, onClose]);

	const now = ticketHold.kind === "ready" ? ticketHold.held.data.now : undefined;
	const allowed = useMemo(() => {
		if (now?.kind !== "ticket") return null;
		return allowedColumnsFor(board, columnId, seen, now.details);
	}, [board, columnId, seen, now]);
	const jiraHref = now?.kind === "ticket" ? safeHref(now.details.href) : undefined;

	const positionAnchor = useMemo(() => {
		if (anchor instanceof Element) return anchor;
		const { x, y } = anchor;
		return {
			getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }),
		};
	}, [anchor]);

	const close = () => onOpenChange(false);

	const copyKey = () => {
		void navigator.clipboard.writeText(ticket.key).then(
			() => onCopied(ticket.key, true),
			() => onCopied(ticket.key, false),
		);
		close();
	};

	const finalFocus = () => {
		if (closingByActionRef.current) return false;
		const trigger = document.querySelector<HTMLElement>(`[data-jb-card-trigger="${CSS.escape(ticket.key)}"]`);
		return trigger ?? true;
	};

	return (
		<Menu.Root popup={popup}>
			<Menu.Portal>
				<Menu.Positioner align="start" anchor={positionAnchor} collisionPadding={12} side="bottom" sideOffset={4}>
					<Menu.Popup
						className={`${look.above} ${styles.menuPopup}`}
						data-jb-card-menu={ticket.key}
						data-jb-interactive=""
						finalFocus={finalFocus}
					>
						<Menu.Item
							className={styles.menuItem}
							data-jb-menu-open=""
							onClick={() => {
								closingByActionRef.current = true;
								close();
								onOpen(ticket.key);
							}}
						>
							{t("menuOpen")}
						</Menu.Item>
						<Menu.Separator />
						<Menu.Group>
							<Menu.GroupLabel className={styles.menuGroupLabel}>{t("menuMoveTo")}</Menu.GroupLabel>
							{board.columns.map((column) => {
								const isCurrent = column.id === columnId;
								const isBlocked = !isCurrent && allowed !== null && !allowed.has(column.id);
								const hint = isCurrent ? t("menuCurrent") : isBlocked ? t("noWayFromHere") : undefined;
								return (
									<Menu.Item
										className={styles.menuItem}
										data-jb-menu-move={column.id}
										disabled={isCurrent || isBlocked}
										key={column.id}
										onClick={() => {
											closingByActionRef.current = true;
											close();
											onMoveTo(ticket.key, column.id, seen);
										}}
									>
										<span className={styles.menuRowContent}>
											<span>{column.name}</span>
											{hint === undefined ? null : <span className={styles.menuHint}>{hint}</span>}
										</span>
									</Menu.Item>
								);
							})}
						</Menu.Group>
						<Menu.Separator />
						{/* A browser gives a page the clipboard only over https or on the own computer. */}
						{window.isSecureContext ? (
							<Menu.Item className={styles.menuItem} data-jb-menu-copy="" onClick={copyKey}>
								{t("menuCopyKey")}
							</Menu.Item>
						) : null}
						{jiraHref === undefined ? null : (
							<Menu.LinkItem
								className={styles.menuItem}
								closeOnClick
								data-jb-menu-jira=""
								endAdornment={<OpenInNewIcon />}
								href={jiraHref}
								rel="noreferrer noopener"
								target="_blank"
							>
								{t("menuOpenInJira")}
							</Menu.LinkItem>
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
