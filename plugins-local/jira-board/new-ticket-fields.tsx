// The fields that Jira and the settings give the dialog "New ticket" for one type, each with the control of its kind. An
// open ticket has the same controls for its choices, persons and epic.

import { Field, Input, Link, TextArea } from "@earendil-works/elanor-react";
import { ExpandMoreIcon, Popover, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import type { Entered } from "./draft.ts";
import { canFill, type FaultKind, shownIn, wordsOf } from "./entered.ts";
import { epicHueOf } from "./epic-hue.ts";
import type { HeldBoard } from "./hold.ts";
import look from "./look.module.css";
import { hueStyle, PersonMark } from "./marks.tsx";
import { messages } from "./messages.ts";
import styles from "./new-ticket.module.css";
import { NewField, PickOne, PickSome } from "./new-ticket-parts.tsx";
import type { Board, EditField, Epic } from "./own.ts";
import { PeopleChoice } from "./people-choice.tsx";
import ticketStyles from "./ticket.module.css";

/** What a control needs: its field, what stands in it, and what a change of the person does. */
type ControlProps = {
	readonly held: HeldBoard;
	readonly field: EditField;
	readonly entered: Entered;
	readonly disabled: boolean;
	readonly onEnter: (entered: Entered) => void;
	/** Hears when a list opens and closes. */
	readonly onOpen?: (isOpen: boolean) => void;
};

/** What a field of the dialog needs. */
type FieldProps = ControlProps & {
	readonly fault: FaultKind | undefined;
	/** The page of the project in Jira, `""` when there is none. */
	readonly jiraHref: string;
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

/** The control for the kind of `field`. */
export function Control(props: ControlProps) {
	const { t } = useMessages(messages);
	const { field, entered, disabled, onEnter, onOpen } = props;
	const { kind, required } = field;
	if (kind === "person") return <PersonField {...props} />;
	if (entered.kind === "picked") {
		const choices = field.choices ?? [];
		const options = choices.map(({ id, name }) => ({ id, label: name }));
		const pick = (ids: readonly string[]) =>
			onEnter({ kind: "picked", picked: choices.filter(({ id }) => ids.includes(id)) });
		const none = t(required ? "newTicketChoose" : "ticketNone");
		const shown = wordsOf(entered) || <span className={styles.mutedText}>{none}</span>;
		const list = {
			options,
			disabled,
			label: `${field.name}: ${wordsOf(entered) || none}`,
			mark: "choice",
			onOpen,
			children: shown,
		};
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
function PersonField({ held, field, entered, disabled, onEnter, onOpen }: ControlProps) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const open = (isOpen: boolean) => {
		popup.onOpenChange(isOpen);
		onOpen?.(isOpen);
	};
	const picked = entered.kind === "picked" ? entered.picked[0] : undefined;
	const shown = picked?.name ?? t(field.required ? "newTicketChoose" : "ticketNobody");
	return (
		<Popover.Root popup={{ ...popup, onOpenChange: open }}>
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
								open(false);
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

/** What the list of epics shows of one. */
export type EpicOption = Pick<Epic, "key" | "name" | "hue">;

/** The epics of the board, and the one that the settings fill in, which can be on no card of it. */
export function epicsFor(board: Board, field: EditField | undefined): readonly EpicOption[] {
	const key = field === undefined ? "" : wordsOf(shownIn(field, undefined));
	if (key === "" || board.epics.some((one) => one.key === key)) return board.epics;
	return [...board.epics, { key, name: "", hue: "grey" }];
}

/** The epic, out of those of the board: Jira names no choices for it. */
export function EpicChoice({
	field,
	epics,
	epicKey,
	disabled,
	onPick,
	onOpen,
}: {
	readonly field: EditField;
	readonly epics: readonly EpicOption[];
	/** `null`: none. */
	readonly epicKey: string | null;
	readonly disabled: boolean;
	readonly onPick: (key: string | null) => void;
	readonly onOpen?: (isOpen: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const none = t(field.required ? "newTicketChoose" : "newTicketNoEpic");
	const chosen = epics.find((one) => one.key === epicKey);
	return (
		<PickOne
			disabled={disabled}
			label={`${field.name}: ${epicKey ?? none}`}
			mark="epic"
			none={field.required ? undefined : none}
			onOpen={onOpen}
			onPick={onPick}
			options={epics.map((epic) => ({ id: epic.key, label: <EpicLine epic={epic} /> }))}
			value={epicKey}
		>
			{chosen === undefined ? (
				<span className={styles.mutedText}>{epicKey ?? none}</span>
			) : (
				<EpicLine epic={chosen} />
			)}
		</PickOne>
	);
}

function EpicLine({ epic }: { readonly epic: EpicOption }) {
	return (
		<span className={styles.optionRow} style={hueStyle(epicHueOf(epic))}>
			<span aria-hidden="true" className={styles.epicDot} />
			<span className={styles.epicKey}>{epic.key}</span>
			<span className={styles.optionText}>{epic.name}</span>
		</span>
	);
}
