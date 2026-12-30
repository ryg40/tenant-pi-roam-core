// The window that each prompt has over the board: its title, its content, and its buttons. On a phone it is the screen.

import { IconButton, Modal } from "@earendil-works/elanor-react";
import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useRef } from "react";
import type { HeldBoard } from "./hold.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { Board } from "./own.ts";
import styles from "./prompt.module.css";

/** What the sheet of a prompt gets. */
export type PromptSheetProps = {
	readonly held: HeldBoard;
	readonly board: Board;
	readonly ticketKey: string;
	readonly onClose: () => void;
};

/** The window. `isBusy`: something is on its way to Jira, so it stays open. */
export function PromptFrame({
	title,
	isBusy = false,
	onClose,
	children,
	actions,
}: {
	readonly title: string;
	readonly isBusy?: boolean;
	readonly onClose: () => void;
	readonly children: ReactNode;
	/** The buttons at the foot. */
	readonly actions?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const body = useRef<HTMLDivElement>(null);
	return (
		// A press beside it does not close it: that is mostly a slip.
		<Modal.Root disablePointerDismissal onOpenChange={(next) => (next || isBusy ? undefined : onClose())} open>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport className={styles.viewport}>
					<Modal.Popup
						className={`${look.above} ${styles.sheet}`}
						data-jb-prompt-sheet=""
						// Not on a button: an Enter too many would close a text, or send one that nobody read.
						initialFocus={body}
					>
						<div className={styles.sheetHead}>
							<Modal.Title className={styles.sheetTitle}>{title}</Modal.Title>
							<Modal.Close
								render={
									<IconButton
										aria-label={t("chatClose")}
										density="compact"
										disabled={isBusy}
										hierarchy="tertiary"
									/>
								}
							>
								<CloseIcon />
							</Modal.Close>
						</div>
						<Modal.Body className={styles.sheetBody} ref={body} tabIndex={-1}>
							{children}
						</Modal.Body>
						{actions === undefined ? null : (
							<Modal.Actions className={styles.sheetActions}>{actions}</Modal.Actions>
						)}
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}
