// The mark of an agent's state, and the same as the icon of a tab.

import { type ComponentType, memo } from "react";
import type { Group } from "./own.ts";
import styles from "./state-mark.module.css";

/** The mark; `null`: a plain shell. It says nothing to a screen reader: the words stand beside it or in the name. */
export const StateMark = memo(function StateMark({ group }: { readonly group: Group | null }) {
	return <span aria-hidden="true" className={styles.mark} data-hc-state={group ?? "shell"} />;
});

/** The mark as an icon that takes no props. One component for each state, so a tab does not mount it anew. */
export const STATE_ICONS: Readonly<Record<Group | "shell", ComponentType>> = {
	"needs-you": () => <StateMark group="needs-you" />,
	done: () => <StateMark group="done" />,
	working: () => <StateMark group="working" />,
	idle: () => <StateMark group="idle" />,
	shell: () => <StateMark group={null} />,
};
