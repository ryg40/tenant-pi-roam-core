// The mark of the state of an agent, in the rail and in the head of a chat. Uses servr's state icons.

import styles from "./mark.module.css";
import type { State } from "./own.ts";
import { Icon } from "./sprite.tsx";

/** The mark. It says nothing to a screen reader: the words stand beside it. */
export function Mark({ state }: { readonly state: State }) {
	return (
		<span aria-hidden="true" className={styles.mark} data-state={state}>
			{state === "blocked" ? (
				<Icon name="wait" size="small" />
			) : state === "working" ? (
				<Icon name="arc" size="small" />
			) : state === "error" ? (
				<Icon name="err" size="small" />
			) : state === "done" ? (
				<span className={styles.doneDot} />
			) : (
				<Icon name="idle" size="small" />
			)}
		</span>
	);
}
