// The mark of the state of an agent, on the page and in the rail.

import styles from "./mark.module.css";
import type { Group } from "./own.ts";

/** The mark. It says nothing to a screen reader: the word stands beside it. */
export function Mark({ group }: { readonly group: Group }) {
	return <span aria-hidden="true" className={styles.mark} data-hc-agents-mark={group} />;
}
