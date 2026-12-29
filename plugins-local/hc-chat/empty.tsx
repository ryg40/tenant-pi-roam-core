// A chat with nothing to list, in the middle of its page.

import type { ReactNode } from "react";
import styles from "./thread-view.module.css";

/** A state with nothing to list. */
export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<div className={styles.empty} data-hc-chat-empty="">
			<strong>{title}</strong>
			{children === undefined ? null : <p>{children}</p>}
		</div>
	);
}
