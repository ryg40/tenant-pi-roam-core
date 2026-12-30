// The fields that Jira and the settings give the dialog "New ticket" for one type, each with the control of its kind.

import { Field, Input, Link, TextArea } from "@earendil-works/elanor-react";
import { ExpandMoreIcon, Popover, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import type { Entered } from "./draft.ts";
import { canFill, type FaultKind, wordsOf } from "./entered.ts";
import type { HeldBoard } from "./hold.ts";
import look from "./look.module.css";
import { PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import styles from "./new-ticket.module.css";
import { NewField, PickOne, PickSome } from "./new-ticket-parts.tsx";
import type { FormField } from "./own.ts";
import { PeopleChoice } from "./people-choice.tsx";
import ticketStyles from "./ticket.module.css";

/** What a field of the dialog needs: what stands in it, and what a change of the person does. */
type FieldProps = {
	readonly held: HeldBoard;
	readonly field: FormField;
	readonly entered: Entered;
	readonly fault: FaultKind | undefined;
	/** The page of the project in Jira, `""` when there is none. */
	readonly jiraHref: string;
	readonly disabled: boolean;
	readonly onEnter: (entered: Entered) => void;
};

/** One field of the form, or the words that nothing here can fill it. */
export function JiraFieldInput(props: FieldProps) {
	const { t } = useMessages(messages);
	const { field, fault, jiraHref } = props;
	const isLong = field.kind === "text" || !canFill(field);
	return (
		<NewField
			fault={fault}
			hint={field.kind === "words" ? t("newTicketWordsHint") : undefined}
			label={field.name}
			name={field.id}
			needed={field.required}
			wide={isLong}
		>
			{canFill(field) ? (
				<Control {...props} />
			) : (
				<p className={styles.cannot} data-jb-new-cannot="">
					{t("newTicketCannot")}{" "}
					{jiraHref === "" ? null : (
						<Link href={jiraHref} rel="noopener noreferrer" target="_blank">
							{t("newTicketMakeInJira")}
						</Link>
					)}
				</p>
			)}
		</NewField>
	);
}

function Control(props: FieldProps) {
	const { t } = useMessages(messages);
	const { field, entered, disabled, onEnter } = props;
	const { kind, required } = field;
	if (kind === "person") return <PersonField {...props} />;
	if (entered.kind === "picked") {
		const choices = field.choices ?? [];
		const options = choices.map(({ id, name }) => ({ id, label: name }));
		const pick = (ids: readonly string[]) =>
			onEnter({ kind: "picked", picked: choices.filter(({ id }) => ids.includes(id)) });
		const none = t(required ? "newTicketChoose" : "ticketNone");
		const shown = wordsOf(entered) || <span className={styles.mutedText}>{none}</span>;
		const list = { options, disabled, mark: "choice", children: shown };
		if (kind === "choices") return <PickSome {...list} onPick={pick} value={entered.picked.map(({ id }) => id)} />;
		return (
			<PickOne
				{...list}
				none={required ? undefined : none}
				onPick={(id) => pick(id === null ? [] : [id])}
				value={entered.picked[0]?.id ?? null}
			/>
		);
	}
	const input = { disabled, onValueChange: (text: string) => onEnter({ kind: "typed", text }), value: entered.text };
	switch (kind) {
		case "text":
			return <TextArea {...input} rows={4} />;
		case "date":
			return <Field.Control {...input} className={styles.date} type="date" />;
		case "time":
			return <Field.Control {...input} className={styles.date} type="datetime-local" />;
		default:
			return <Input {...input} inputMode={kind === "number" ? "decimal" : undefined} />;
	}
}

/** A person of the project, found by a part of the name. */
function PersonField({ held, field, entered, disabled, onEnter }: FieldProps) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const picked = entered.kind === "picked" ? entered.picked[0] : undefined;
	const shown = picked?.name ?? t(field.required ? "newTicketChoose" : "ticketNobody");
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger aria-label={`${field.name}: ${shown}`} className={styles.personTrigger} disabled={disabled}>
				<PersonMark label={shown} person={picked ?? null} size="small" />
				<span className={picked === undefined ? styles.mutedText : styles.optionText}>{shown}</span>
				<ExpandMoreIcon />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" sideOffset={4}>
					<Popover.Popup className={`${look.above} ${ticketStyles.peoplePopup}`}>
						<PeopleChoice
							chosen={picked?.id ?? null}
							label={field.name}
							needed={field.required}
							of={held}
							onPick={(person) => {
								popup.onOpenChange(false);
								onEnter({ kind: "picked", picked: person === null ? [] : [person] });
							}}
							search={(text, ctx) => held.plain.people({ text }, ctx)}
							seen={(ctx) => held.plain.seen({ what: "person" }, ctx)}
						/>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
