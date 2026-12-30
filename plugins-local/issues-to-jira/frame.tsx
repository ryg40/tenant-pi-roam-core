// The dialog of this plugin: a title, what scrolls, and the buttons that stay in view.

import { IconButton, Modal } from "@earendil-works/elanor-react";
import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode, RefObject } from "react";
import styles from "./frame.module.css";
import look from "./look.module.css";
import { messages } from "./messages.ts";

/** The dialog, open as long as it is drawn. A press beside it does not close it: that is mostly a slip. */
export function Frame({
	title,
	onClose,
	children,
	actions,
	focus,
	data,
}: {
	readonly title: string;
	readonly onClose: () => void;
	readonly children: ReactNode;
	readonly actions?: ReactNode;
	/** What has the focus at first. */
	readonly focus?: RefObject<HTMLElement | null>;
	readonly data: string;
}) {
	const { t } = useMessages(messages);
	return (
		<Modal.Root disablePointerDismissal onOpenChange={(open) => (open ? undefined : onClose())} open>
			<Modal.Portal>
				<Modal.Backdrop />
				<Modal.Viewport>
					<Modal.Popup
						className={`${look.above} ${styles.frame}`}
						data-jira-frame={data}
						{...(focus === undefined ? {} : { initialFocus: focus })}
					>
						<header className={styles.head}>
							<Modal.Title className={styles.title}>{title}</Modal.Title>
							<Modal.Close render={<IconButton aria-label={t("close")} hierarchy="tertiary" />}>
								<CloseIcon />
							</Modal.Close>
						</header>
						<Modal.Body className={styles.body}>{children}</Modal.Body>
						{actions === undefined ? null : <footer className={styles.actions}>{actions}</footer>}
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}
