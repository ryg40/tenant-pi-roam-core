// The open editor of a typed field: the input, its two buttons, and the value of Jira beside a draft that is older.

import { Button, IconButton, Input } from "@earendil-works/elanor-react";
import { CheckIcon, CloseSmallIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import type { FieldDraft } from "./draft.ts";
import { messages } from "./messages.ts";
import styles from "./ticket.module.css";

/** The editor of `draft`. Only Enter and the buttons save; without the focus the draft stays. */
export function FieldEditor({
	draft,
	label,
	name,
	now,
	className,
	type = "text",
}: {
	readonly draft: FieldDraft;
	readonly label: string;
	/** Marks the input: `data-ticket-<name>-input`. */
	readonly name: "title" | "points" | "due" | "label";
	/** The value in Jira now, in words. */
	readonly now: string;
	readonly className: string;
	readonly type?: "text" | "date";
}) {
	const { t } = useMessages(messages);
	const dateRef = useRef<HTMLInputElement>(null);
	/** A date with a part missing: its value is empty, as if nobody had typed. */
	const isUnfinished = () => dateRef.current?.validity.badInput ?? false;
	const whenWhole = (save: () => void) => () => (isUnfinished() ? draft.refuse(t("ticketDateUnfinished")) : save());
	const input = {
		"aria-label": label,
		autoFocus: draft.isOpened,
		className,
		[`data-ticket-${name}-input`]: "",
		readOnly: draft.isSending,
		value: draft.text ?? "",
	};
	return (
		<fieldset
			aria-label={label}
			className={styles.editor}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget) && !isUnfinished()) draft.leave();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					event.stopPropagation();
					draft.cancel();
				} else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
					event.preventDefault();
					if (!event.repeat && !event.nativeEvent.isComposing) whenWhole(draft.save)();
				}
			}}
		>
			<div className={styles.editorRow}>
				{type === "date" ? (
					<input
						{...input}
						onChange={(event) => draft.type(event.currentTarget.value)}
						ref={dateRef}
						type="date"
					/>
				) : (
					<Input
						{...input}
						inputMode={name === "points" ? "decimal" : undefined}
						onValueChange={draft.type}
						placeholder={name === "label" ? label : undefined}
					/>
				)}
				{draft.isSending ? null : (
					<>
						<IconButton
							aria-label={t("ticketSave")}
							data-ticket-save=""
							density="compact"
							hierarchy="secondary"
							onClick={whenWhole(draft.save)}
							title={t("ticketSave")}
						>
							<CheckIcon />
						</IconButton>
						<IconButton
							aria-label={t("cancel")}
							data-ticket-cancel=""
							density="compact"
							hierarchy="tertiary"
							onClick={draft.cancel}
							title={t("cancel")}
						>
							<CloseSmallIcon />
						</IconButton>
					</>
				)}
			</div>
			{draft.isChanged ? (
				<div className={styles.editorNow} data-ticket-now="">
					<span>{t("ticketNowInJira", now)}</span>
					<Button
						data-ticket-save-anyway=""
						density="compact"
						hierarchy="tertiary"
						onClick={whenWhole(draft.saveAnyway)}
					>
						{t("ticketSaveAnyway")}
					</Button>
				</div>
			) : null}
		</fieldset>
	);
}
