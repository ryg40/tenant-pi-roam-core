// What the left and the right rail have in common, so that both look and count the same.

import { Chip } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import { messages, type Words } from "./messages.ts";
import type { Group, Terminal } from "./own.ts";
import styles from "./rail-common.module.css";

/** How often the page counts the times on. They show whole minutes. */
const TICK_MS = 10_000;

/** The time now, counted on while the caller shows. */
export function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

/** The state in words; `current`: it is that of now. A shell has none that could be old. */
export function stateText(group: Group | null, current: boolean, t: Words): string {
	return current || group === null ? t(group ?? "shell") : t("stateOld");
}

/** How long an agent has its state; nothing for a shell, and while the state is not that of now. */
export function sinceText({ since, group }: Terminal, current: boolean, now: number, t: Words): string {
	return since === null || group === null || !current ? "" : t("time", Math.max(0, now - since));
}

/** The red number of the agents that need the person. */
export function NeedsCount({ count }: { readonly count: number }) {
	const { t } = useMessages(messages);
	const label = t("needYou", count);
	return (
		<span aria-label={label} className={styles.needs} data-hc-needs-count={count} role="img" title={label}>
			{count > 99 ? "99+" : count}
		</span>
	);
}

/** The coloured pill for a page's new items: same pill as `NeedsCount`, not in the "needs you" red. */
export function PageCountPill({ count, label }: { readonly count: number; readonly label: string }) {
	return (
		<span
			aria-label={label}
			className={`${styles.needs} ${styles.info}`}
			data-hc-page-count={count}
			role="img"
			title={label}
		>
			{count > 99 ? "99+" : count}
		</span>
	);
}

/** The name of a group of rows. `mark` stands before it. */
export function Pill({
	children,
	mark,
	title,
}: {
	readonly children: string;
	readonly mark?: ReactNode;
	readonly title?: string;
}) {
	return (
		<Chip.Root className={styles.pill} title={title} variant="soft">
			{mark}
			<Chip.Label>{children}</Chip.Label>
		</Chip.Root>
	);
}
