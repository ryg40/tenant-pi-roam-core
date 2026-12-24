// The mark of the state of an agent, in the inbox and in the head of a chat.

import styles from "./mark.module.css";
import type { State } from "./own.ts";

/** The mark. It says nothing to a screen reader: the words stand beside it. */
export function Mark({ state }: { readonly state: State }) {
	return <span aria-hidden="true" className={styles.mark} data-state={state} />;
}
