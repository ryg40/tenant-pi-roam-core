// The editor of one field in the card of a draft. What is entered stays through a redraw until it is saved or left.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { fieldIn, fieldsOf, isSummary } from "./check.ts";
import { FieldControl } from "./field-control.tsx";
import { type Entered, type HeldDesk, Typed } from "./hold.ts";
import styles from "./jira.module.css";
import type { JiraField } from "./jira-board.ts";
import { messages } from "./messages.ts";
import type { Aim, Draft, DraftField } from "./own.ts";

/** The editor of `field` of `draft`. */
export function FieldEditor({
	held,
	draft,
	field,
	aim,
	onClose,
}: {
	readonly held: HeldDesk;
	readonly draft: Draft;
	readonly field: DraftField;
	readonly aim: Aim | undefined;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [typed, setTyped] = usePageSlot(Typed, draft.id);
	const entered: Entered = typed?.field === field.field ? typed.entered : field;
	const known = isSummary(field) || aim?.kind !== "form" ? undefined : fieldIn(fieldsOf(aim.form), field.field);
	const close = () => {
		setTyped(null);
		onClose();
	};
	const save = async () => {
		const { id, version } = draft;
		const { values, ids } = entered;
		const change = { field: field.field, label: field.label, values: values.map((one) => one.trim()) };
		const chosen = ids === undefined ? {} : { ids: [...ids] };
		const { kind } = await action.run((ctx) => held.plain.edit({ id, version, ...change, ...chosen }, ctx));
		if (kind === "done") close();
	};
	return (
		<form
			className={styles.editor}
			data-jira-editor={field.field}
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<strong className={styles.editorLabel}>{field.label}</strong>
			<FieldControl
				entered={entered}
				held={held}
				known={known ?? { kind: guessed(field), choices: null }}
				label={field.label}
				onEnter={(next) => setTyped({ field: field.field, entered: next })}
				project={draft.project}
			/>
			<div className={styles.bar}>
				<Button data-jira-save="" disabled={action.pending} type="submit">
					{t("save")}
				</Button>
				<Button hierarchy="tertiary" onClick={close} type="button">
					{t("cancel")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</form>
	);
}

/** What a field is without the words of Jira: enough for a control that fits. */
function guessed({ field, write }: DraftField): JiraField["kind"] {
	if (field.toLowerCase() === "labels") return "words";
	return write !== "" || /description|environment/i.test(field) ? "text" : "line";
}
