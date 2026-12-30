// "Goes well with": what a press adds to the selected entries.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./finder.module.css";
import { type Entry, shortName } from "./library.ts";
import { messages } from "./messages.ts";

/** The offers; nothing without one. */
export function GoesWell({
	offered,
	onAdd,
}: {
	readonly offered: readonly Entry[];
	/** This button goes with the press, so the caller moves the focus. */
	readonly onAdd: (name: string) => void;
}) {
	const { t } = useMessages(messages);
	if (offered.length === 0) return null;
	return (
		<div className={styles.offered}>
			<span>{t("goesWellWith")}</span>
			{offered.map(({ name, title, description }) => (
				<button
					aria-label={t("addName", shortName(title))}
					data-prompts-add={name}
					key={name}
					onClick={() => onAdd(name)}
					title={description}
					type="button"
				>
					+ {shortName(title)}
				</button>
			))}
		</div>
	);
}
