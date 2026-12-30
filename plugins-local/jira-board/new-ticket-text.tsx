// The text of a new ticket: its field, which begins with the text of the type, and what of it goes to Jira.

import { Button, Collapsible, TextArea } from "@earendil-works/elanor-react";
import { ExpandMoreIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Draft } from "./draft.ts";
import { canFill, type FaultKind, shownIn, wordsOf } from "./entered.ts";
import { messages } from "./messages.ts";
import styles from "./new-ticket.module.css";
import { NewField } from "./new-ticket-parts.tsx";
import type { TicketForm, TicketType } from "./own.ts";

/** The limit of `Description`. */
const MAX_TEXT = 32_767;

/** The text of the ticket. It begins with the one of the type; a typed one stays when the type changes. */
export function DescriptionField({
	draft,
	form,
	type,
	fault,
	disabled,
	change,
}: {
	readonly draft: Draft | null;
	/** `undefined`: it is not read yet. */
	readonly form: TicketForm | undefined;
	readonly type: TicketType;
	readonly fault: FaultKind | undefined;
	readonly disabled: boolean;
	readonly change: (next: Partial<Draft>) => void;
}) {
	const { t } = useMessages(messages);
	const typed = draft?.description;
	const replaced = draft?.replaced;
	if (form === undefined) return null;
	const { template } = form;
	if (template === null) {
		return typed === undefined ? null : (
			<p className={styles.note} data-jb-new-text-kept="">
				{t("newTicketNoDescription", type.name)}
			</p>
		);
	}
	const isOther = typed !== undefined && typed.from !== template.text;
	return (
		<>
			<NewField fault={fault} label={t("newTicketDescription")} name="description" needed={template.required} wide>
				<TextArea
					className={styles.text}
					data-jb-new-text=""
					disabled={disabled}
					maxLength={MAX_TEXT}
					onValueChange={(text) => {
						const from = typed?.from ?? template.text;
						change({ description: text === template.text ? undefined : { text, from } });
					}}
					rows={12}
					value={typed?.text ?? template.text}
				/>
			</NewField>
			{isOther || replaced !== undefined ? (
				<div className={styles.note}>
					{isOther ? <span>{t("newTicketTextStays")}</span> : null}
					{isOther ? (
						<Button
							data-jb-new-text-swap=""
							density="compact"
							disabled={disabled}
							hierarchy="secondary"
							onClick={() => change({ description: undefined, replaced: typed })}
							type="button"
						>
							{t("newTicketUseText", type.name)}
						</Button>
					) : (
						<Button
							data-jb-new-text-back=""
							density="compact"
							disabled={disabled}
							hierarchy="secondary"
							onClick={() => change({ description: replaced, replaced: typed })}
							type="button"
						>
							{t("newTicketTextBack")}
						</Button>
					)}
				</div>
			) : null}
		</>
	);
}

/** What the person does not see in the form: the text without its hints, and what the settings fill in unseen. */
export function JiraGets({ form, text }: { readonly form: TicketForm; readonly text: string }) {
	const { t } = useMessages(messages);
	const unseen = [...(form.epic === null ? [] : [form.epic]), ...form.fields].filter(
		(field) => (!field.shown || !canFill(field)) && field.value !== null,
	);
	if (unseen.length === 0 && form.template === null) return null;
	return (
		<Collapsible.Root>
			<Collapsible.Trigger className={styles.getsTrigger} data-jb-new-gets="">
				<ExpandMoreIcon />
				{t("newTicketGets")}
			</Collapsible.Trigger>
			<Collapsible.Panel className={styles.getsPanel}>
				{unseen.length === 0 ? null : (
					<>
						<p className={styles.hint}>{t("newTicketFilledIn")}</p>
						<dl className={styles.filled}>
							{unseen.map((field) => (
								<div key={field.id}>
									<dt>{field.name}</dt>
									<dd>{wordsOf(shownIn(field, undefined))}</dd>
								</div>
							))}
						</dl>
					</>
				)}
				{form.template === null ? null : text === "" ? (
					<p className={styles.hint}>{t("newTicketGetsNoText")}</p>
				) : (
					<p className={styles.plainText}>{text}</p>
				)}
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}
