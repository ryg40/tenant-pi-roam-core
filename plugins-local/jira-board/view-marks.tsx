// What the board does not show and no filter of the toolbar says: that only some tickets show, and which columns are
// hidden. Each line has the button that ends it.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./chat.module.css";
import type { BoardViewPrefs } from "./filter.ts";
import { messages } from "./messages.ts";
import type { Column } from "./own.ts";

/** The lines, or nothing while all shows. */
export function ViewMarks({
	prefs: { filter, hidden },
	columns,
	onShowAll,
	onShowColumns,
}: {
	readonly prefs: BoardViewPrefs;
	readonly columns: readonly Column[];
	readonly onShowAll: () => void;
	readonly onShowColumns: () => void;
}) {
	const { t } = useMessages(messages);
	const names = columns.filter(({ id }) => hidden.includes(id)).map(({ name }) => name);
	// A filter that names each column hides none.
	const isHiding = names.length > 0 && names.length < columns.length;
	if (filter.only.length === 0 && !isHiding) return null;
	return (
		<div className={styles.marks}>
			{filter.only.length === 0 ? null : (
				<p className={styles.mark} data-jb-only="">
					<span>{t("viewOnly", filter.only.length)}</span>
					<Button
						aria-label={t("viewShowAllLabel")}
						className={styles.markButton}
						density="compact"
						hierarchy="tertiary"
						onClick={onShowAll}
					>
						{t("viewShowAll")}
					</Button>
				</p>
			)}
			{isHiding ? (
				<p className={styles.mark} data-jb-hidden="">
					<span>{t("viewHidden", names)}</span>
					<Button
						aria-label={t("viewShowColumnsLabel")}
						className={styles.markButton}
						density="compact"
						hierarchy="tertiary"
						onClick={onShowColumns}
					>
						{t("viewShowColumns")}
					</Button>
				</p>
			) : null}
		</div>
	);
}
