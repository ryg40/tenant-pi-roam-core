// The head of a group: a press folds and opens it. It has the value that its records share, and their number.

import { ExpandMoreIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useBase } from "./base.ts";
import { textOf } from "./core/values.ts";
import styles from "./group-head.module.css";
import { messages } from "./messages.ts";
import type { Line } from "./rows.ts";
import { ValueView } from "./value.tsx";

/** The head of the group `line`. */
export function GroupHead({
	line: { id, field, value, count, isFolded },
	top,
	onFold,
}: {
	readonly line: Extract<Line, { kind: "group" }>;
	readonly top: number;
	readonly onFold: (id: string) => void;
}) {
	const { names } = useBase();
	const { t } = useMessages(messages);
	const name = value === null ? t("without", field.name) : textOf(field, value, names);
	return (
		<div className={styles.group} style={{ transform: `translateY(${top}px)` }}>
			<button
				aria-expanded={!isFolded}
				aria-label={`${t("foldGroup", name)}, ${t("records", count)}`}
				className={styles.press}
				onClick={() => onFold(id.slice(1))}
				type="button"
			>
				<ExpandMoreIcon className={styles.arrow} />
				{value === null ? (
					<span className={styles.none}>{name}</span>
				) : (
					<ValueView field={field} isPlain value={value} />
				)}
				<span className={styles.count}>{count.toLocaleString("en-US")}</span>
			</button>
		</div>
	);
}
