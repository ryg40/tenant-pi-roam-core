// A value as it shows in a cell, a card and the panel: text, a colored pill for each option, a chip for each link. Each
// text of the tables is drawn as text; an address becomes a link only when it is one of the web.

import { CheckIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { MouseEvent } from "react";
import { useBase } from "./base.ts";
import type { Color, Field, Option, Value } from "./core/types.ts";
import { optionOf, webAddress } from "./core/values.ts";
import { messages } from "./messages.ts";
import styles from "./value.module.css";

/** An option as a pill in its color. */
export function Pill({
	option: { name, color },
}: {
	readonly option: { readonly name: string; readonly color: Color };
}) {
	return (
		<span className={styles.pill} data-color={color}>
			{name}
		</span>
	);
}

/** One value. `isPlain` leaves out what can be pressed, for a place that is a button itself. */
export function ValueView({
	field,
	value,
	isPlain = false,
}: {
	readonly field: Field;
	readonly value: Value | undefined;
	readonly isPlain?: boolean;
}) {
	const { t } = useMessages(messages);
	if (value === undefined) return null;
	switch (field.type) {
		case "select":
		case "multi":
			return (typeof value === "object" ? value : [value]).map((id) => {
				const option: Option | undefined = optionOf(field, id);
				return option === undefined ? null : <Pill key={option.id} option={option} />;
			});
		case "link":
			return typeof value === "object" ? value.map((to) => <LinkChip isPlain={isPlain} key={to} to={to} />) : null;
		case "checkbox":
			return <CheckIcon aria-label={t("yes")} className={styles.check} />;
		case "date":
			return <span className={styles.text}>{dateText(String(value))}</span>;
		case "number":
			return (
				<span className={styles.number}>
					{Number(value).toLocaleString("en-US", { maximumFractionDigits: 10 })}
				</span>
			);
		case "url": {
			const address = webAddress(String(value));
			if (address === undefined || isPlain) return <span className={styles.text}>{String(value)}</span>;
			return (
				<a
					className={styles.address}
					href={address}
					onClick={(event) => event.stopPropagation()}
					rel="noreferrer noopener"
					tabIndex={-1}
					target="_blank"
				>
					{address.replace(/^https?:\/\//i, "")}
				</a>
			);
		}
		case "text":
		case "long":
			return <span className={styles.text}>{String(value)}</span>;
	}
}

/** A linked record, which a press opens. A key without a record is grey; a deleted record shows nothing. */
export function LinkChip({ to, isPlain }: { readonly to: number | string; readonly isPlain: boolean }) {
	const { records, nameOf, openRecord } = useBase();
	const { t } = useMessages(messages);
	if (typeof to === "string")
		return (
			<span className={styles.chip} data-waiting="" title={t("waiting")}>
				{to}
			</span>
		);
	const record = records.get(to);
	if (record === undefined) return null;
	const name = nameOf(record) || t("unnamed");
	if (isPlain) return <span className={styles.chip}>{name}</span>;
	return (
		<button
			className={styles.chip}
			onClick={(event: MouseEvent) => {
				event.stopPropagation();
				openRecord(to);
			}}
			tabIndex={-1}
			title={t("openRecord", name)}
			type="button"
		>
			{name}
		</button>
	);
}

/** A day as it is written, and the time of a date in the zone of the reader. */
export function dateText(value: string): string {
	if (value.length === 10) return value;
	const date = new Date(value);
	const two = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
