// The control for one field of a ticket: a list of what Jira takes, a day, a person, or text, by what the field is.

import { Button, Checkbox, Field, Input, TextArea } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { isSame } from "./check.ts";
import { Choice } from "./choice.tsx";
import { type Entered, type HeldDesk, useReading, useSettled, useTold } from "./hold.ts";
import styles from "./jira.module.css";
import type { JiraField } from "./jira-board.ts";
import { messages } from "./messages.ts";

/** The control. `project` is the key of the project whose persons can be chosen. */
export function FieldControl({
	held,
	known: { kind, choices },
	label,
	project,
	entered,
	onEnter,
	rows = 10,
}: {
	readonly held: HeldDesk;
	readonly known: Pick<JiraField, "kind" | "choices">;
	readonly label: string;
	readonly project: string;
	readonly entered: Entered;
	readonly onEnter: (entered: Entered) => void;
	/** The lines of a long text. */
	readonly rows?: number;
}) {
	const { t } = useMessages(messages);
	const { values } = entered;
	const [text = ""] = values;
	const type = (next: string) => onEnter({ values: next.trim() === "" ? [] : [next] });
	switch (kind) {
		case "other":
			return <p className={styles.quiet}>{t("cannotFill")}</p>;
		case "choice": {
			if (choices === null) return <p className={styles.quiet}>{t("cannotFill")}</p>;
			// A draft of before has only the name.
			const now = choices.find(({ id, name }) =>
				entered.ids === undefined ? isSame(name, text) : id === entered.ids[0],
			);
			return (
				<Choice
					data="value"
					items={[{ value: "", label: t("none") }, ...choices.map(({ id, name }) => ({ value: id, label: name }))]}
					label={label}
					onPick={(next) => onEnter(picked(choices.filter(({ id }) => id === next)))}
					value={now?.id ?? ""}
				/>
			);
		}
		case "choices": {
			if (choices === null) return <p className={styles.quiet}>{t("cannotFill")}</p>;
			const isOn = ({ id, name }: { readonly id: string; readonly name: string }) =>
				entered.ids === undefined ? values.some((value) => isSame(value, name)) : entered.ids.includes(id);
			return (
				<fieldset aria-label={label} className={styles.checks}>
					{choices.map((one) => (
						// biome-ignore lint/a11y/noLabelWithoutControl: the check box inside it is its control.
						<label className={styles.check} key={one.id}>
							<Checkbox.Root
								checked={isOn(one)}
								onCheckedChange={(on) =>
									onEnter(picked(choices.filter((other) => (other === one ? on : isOn(other)))))
								}
							>
								<Checkbox.Indicator />
							</Checkbox.Root>
							{one.name}
						</label>
					))}
				</fieldset>
			);
		}
		case "words":
			return (
				<Input
					aria-label={label}
					autoComplete="off"
					// The spaces between the words are lost in `values`, so the field keeps its own text.
					defaultValue={values.join(" ")}
					onValueChange={(next) =>
						onEnter({ values: [...new Set(next.split(/\s+/).filter((one) => one !== ""))] })
					}
					placeholder={t("words")}
				/>
			);
		case "text":
			return (
				<TextArea
					aria-label={label}
					onChange={(event) => type(event.currentTarget.value)}
					placeholder={t("markdown")}
					rows={rows}
					value={text}
				/>
			);
		case "date":
			return (
				<Field.Control aria-label={label} className={styles.date} onValueChange={type} type="date" value={text} />
			);
		case "time":
			return (
				<Field.Control
					aria-label={label}
					className={styles.date}
					onValueChange={(next) => type(next === "" ? "" : new Date(next).toISOString())}
					type="datetime-local"
					value={localTime(text)}
				/>
			);
		case "person":
			return <PersonControl {...{ held, label, project, entered, onEnter }} />;
		case "line":
		case "number":
		case "ticket":
			return (
				<Input
					aria-label={label}
					autoComplete="off"
					inputMode={kind === "number" ? "decimal" : undefined}
					onValueChange={type}
					value={text}
				/>
			);
	}
}

const picked = (chosen: readonly { readonly id: string; readonly name: string }[]): Entered => ({
	values: chosen.map(({ name }) => name),
	ids: chosen.map(({ id }) => id),
});

/** A time as an input of the browser takes it, in the zone of the person; `""` for a text that is none. */
function localTime(text: string): string {
	const time = new Date(text);
	if (Number.isNaN(time.getTime())) return "";
	const two = (part: number) => String(part).padStart(2, "0");
	const day = `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
	return `${day}T${two(time.getHours())}:${two(time.getMinutes())}`;
}

/** A name to type, and the persons of the project whose names match, to press. */
function PersonControl({
	held,
	label,
	project,
	entered,
	onEnter,
}: {
	readonly held: HeldDesk;
	readonly label: string;
	readonly project: string;
	readonly entered: Entered;
	readonly onEnter: (entered: Entered) => void;
}) {
	const { t } = useMessages(messages);
	const [name = ""] = entered.values;
	const asked = useSettled(name.trim());
	const isChosen = entered.ids !== undefined;
	const isAsked = asked !== "" && !isChosen && project !== "";
	const { last, error } = useReading(isAsked ? `${project}\n${asked}` : null, (_fresh, ctx) =>
		held.plain.people({ project, text: asked }, ctx),
	);
	useTold(held, "person", last !== undefined);
	const people = isChosen || asked === "" ? [] : (last?.value ?? []).slice(0, 6);
	return (
		<>
			<Input
				aria-label={label}
				autoComplete="off"
				onValueChange={(next) => onEnter({ values: next.trim() === "" ? [] : [next] })}
				value={name}
			/>
			{people.length === 0 ? null : (
				<fieldset aria-label={t("people")} className={styles.people}>
					{people.map((person) => (
						<Button hierarchy="secondary" key={person.id} onClick={() => onEnter(picked([person]))} type="button">
							{person.name}
						</Button>
					))}
				</fieldset>
			)}
			{isAsked && error !== undefined ? <p className={styles.quiet}>{error}</p> : null}
		</>
	);
}
