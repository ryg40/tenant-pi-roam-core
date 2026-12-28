// A state with nothing to list, styled with servr's quiet inbox notice card.

import type { ReactNode } from "react";
import styles from "./inbox-view.module.css";

/** A state with nothing to list. */
export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<div className={styles.empty} data-hc-chat-empty="">
			<strong>{title}</strong>
			{children === undefined ? null : <p className={styles.paneMsg}>{children}</p>}
		</div>
	);
}
