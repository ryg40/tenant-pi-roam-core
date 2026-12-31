// A list to choose from, with a field that finds: the options of a select field, or the records of a linked table. The
// field keeps the focus; the arrows move the mark, and Enter takes the marked entry.

// biome-ignore-all lint/a11y/useSemanticElements: `option` and `select` of HTML cannot show a pill

import { CheckIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId, useState } from "react";
import styles from "./choice-list.module.css";
import { messages } from "./messages.ts";

/** One entry. `text` is what the field searches. */
export type Choice = { readonly id: number; readonly text: string; readonly view: ReactNode };

/** The most entries that are drawn. */
const SHOWN_MAX = 60;

/** The list with its field. */
export function ChoiceList({
	choices,
	chosen,
	label,
	placeholder,
	initial = "",
	onPick,
	onCreate,
}: {
	readonly choices: readonly Choice[];
	readonly chosen: readonly (number | string)[];
	readonly label: string;
	readonly placeholder: string;
	readonly initial?: string;
	readonly onPick: (id: number) => void;
	/** Makes an entry of the typed text. Without it only the entries that are there can be taken. */
	readonly onCreate?: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const id = useId();
	const [text, setText] = useState(initial);
	const [marked, setMarked] = useState(0);
	const words = text.trim().toLowerCase();
	const found = words === "" ? choices : choices.filter((choice) => choice.text.toLowerCase().includes(words));
	const shown = found.slice(0, SHOWN_MAX);
	const canCreate =
		onCreate !== undefined && words !== "" && !choices.some((choice) => choice.text.toLowerCase() === words);
	const last = shown.length - (canCreate ? 0 : 1);
	const at = Math.max(0, Math.min(marked, last));
	const take = (index: number) => {
		const choice = shown[index];
		if (choice !== undefined) onPick(choice.id);
		else if (canCreate) onCreate(text.trim());
		setText("");
	};
	return (
		<>
			<input
				aria-activedescendant={last < 0 ? undefined : `${id}-${at}`}
				aria-controls={id}
				aria-expanded
				aria-label={label}
				autoComplete="off"
				// The person opened this list to choose now.
				// biome-ignore lint/a11y/noAutofocus: the popup is the editor of the cell that was pressed
				autoFocus
				className={styles.field}
				onChange={(event) => {
					setText(event.currentTarget.value);
					setMarked(0);
				}}
				onKeyDown={(event) => {
					if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						event.preventDefault();
						const next = Math.max(0, Math.min(last, at + (event.key === "ArrowDown" ? 1 : -1)));
						setMarked(next);
						document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
					} else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
						event.preventDefault();
						take(at);
					}
				}}
				placeholder={placeholder}
				role="combobox"
				value={text}
			/>
			<div aria-label={label} className={styles.list} id={id} role="listbox" tabIndex={-1}>
				{shown.map((choice, index) => (
					// The field has the keys of the list.
					// biome-ignore lint/a11y/useKeyWithClickEvents: arrows and Enter in the field do the same
					<div
						aria-selected={chosen.includes(choice.id)}
						className={styles.choice}
						data-marked={index === at ? "" : undefined}
						id={`${id}-${index}`}
						key={choice.id}
						onClick={() => take(index)}
						onPointerMove={() => setMarked(index)}
						role="option"
						tabIndex={-1}
					>
						<span className={styles.view}>{choice.view}</span>
						{chosen.includes(choice.id) ? <CheckIcon className={styles.chosen} /> : null}
					</div>
				))}
				{canCreate ? (
					// biome-ignore lint/a11y/useKeyWithClickEvents: arrows and Enter in the field do the same
					<div
						aria-selected={false}
						className={styles.choice}
						data-marked={at === shown.length ? "" : undefined}
						id={`${id}-${shown.length}`}
						onClick={() => take(shown.length)}
						role="option"
						tabIndex={-1}
					>
						{t("createOption", text.trim())}
					</div>
				) : null}
			</div>
			{found.length > shown.length ? (
				<p className={styles.note}>{t("moreFound", found.length - shown.length)}</p>
			) : last < 0 ? (
				<p className={styles.note}>{t("noneFound")}</p>
			) : null}
		</>
	);
}
