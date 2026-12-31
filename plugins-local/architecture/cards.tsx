// A view on a phone: one card for each record, with its name and the first fields of the view that have a value. A press
// opens the record.

import { ChevronRightIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import { useBase } from "./base.ts";
import styles from "./cards.module.css";
import { shownFields } from "./core/csv.ts";
import { GroupHead } from "./group-head.tsx";
import { messages } from "./messages.ts";
import { type Heights, type Lines, linesBetween } from "./rows.ts";
import { useWindow } from "./use-window.ts";
import { ValueView } from "./value.tsx";

/** The heights of the lines, as in `cards.module.css`. */
export const CARD_HEIGHTS: Heights = { group: 44, record: 84, add: 0 };

/** The most fields of a card beside the name. */
const FIELDS_MAX = 5;

/** The cards. */
export function Cards({
	lines: { lines, height },
	onFold,
}: {
	readonly lines: Lines;
	readonly onFold: (id: string) => void;
}) {
	const { view, fields, table, nameOf, openRecord } = useBase();
	const { t } = useMessages(messages);
	const box = useRef<HTMLDivElement>(null);
	const { from, to } = useWindow(box);
	const shown = shownFields(view, fields).filter(({ id }) => id !== table.primary && id !== view.config.group);
	return (
		<div className={styles.box} data-architecture-cards="" ref={box}>
			<div className={styles.content} style={{ height }}>
				{linesBetween(lines, from, to).map((line) => {
					if (line.kind === "group") return <GroupHead key={line.id} line={line} onFold={onFold} top={line.top} />;
					if (line.kind === "add") return null;
					const { id, values } = line.record;
					const name = nameOf(line.record) || t("unnamed");
					return (
						<button
							aria-label={t("openRecord", name)}
							className={styles.card}
							key={line.id}
							onClick={() => openRecord(id)}
							style={{ transform: `translateY(${line.top}px)` }}
							type="button"
						>
							<span className={styles.body}>
								<span className={styles.name}>{name}</span>
								<span className={styles.values}>
									{shown
										.filter((field) => values[field.id] !== undefined && field.type !== "long")
										.slice(0, FIELDS_MAX)
										.map((field) => (
											<ValueView field={field} isPlain key={field.id} value={values[field.id]} />
										))}
								</span>
							</span>
							<ChevronRightIcon />
						</button>
					);
				})}
			</div>
		</div>
	);
}
