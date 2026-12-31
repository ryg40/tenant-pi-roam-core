// What a person sees of a change that Jira does not have: the open editor of a typed field, and the line that shows the
// other value beside a change that is older than the one in Jira, or that has no control any more.

import { Button, CopyButton, IconButton, Input, TextArea } from "@earendil-works/elanor-react";
import { CheckIcon, CloseSmallIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import { type Draft, type FieldDraft, useDraft } from "./draft.ts";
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
	isNumber = name === "points",
	unfinished,
}: {
	readonly draft: FieldDraft;
	readonly label: string;
	/** Marks the input: `data-ticket-<name>-input`. */
	readonly name: "title" | "points" | "due" | "label" | "other";
	/** The value in Jira now, in words. */
	readonly now: string;
	readonly className: string;
	/** `long`: a text of several lines. */
	readonly type?: "text" | "date" | "datetime-local" | "long";
	readonly isNumber?: boolean;
	/** What a date with a part missing says, when no button takes it away. */
	readonly unfinished?: string;
}) {
	const { t } = useMessages(messages);
	const dateRef = useRef<HTMLInputElement>(null);
	/** A date with a part missing: its value is empty, as if nobody had typed. */
	const isUnfinished = () => dateRef.current?.validity.badInput ?? false;
	const whenWhole = (save: () => void) => () =>
		isUnfinished() ? draft.refuse(unfinished ?? t("ticketDateUnfinished")) : save();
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
			<div className={`${styles.editorRow} ${type === "long" ? styles.editorRowLong : ""}`}>
				{type === "long" ? (
					<TextArea {...input} onValueChange={draft.type} rows={8} />
				) : type !== "text" ? (
					<input
						{...input}
						onChange={(event) => draft.type(event.currentTarget.value)}
						ref={dateRef}
						type={type}
					/>
				) : (
					<Input
						{...input}
						inputMode={isNumber ? "decimal" : undefined}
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
				<OtherValue onSave={whenWhole(draft.saveAnyway)} words={t("ticketNowInJira", now)} />
			) : null}
		</fieldset>
	);
}

/** The other one of two values, the one of Jira or the one of the person, with what the person can do about it. */
export function OtherValue({
	words,
	copy,
	onSave,
	onDiscard,
}: {
	readonly words: string;
	/** The text that the button copies. */
	readonly copy?: string;
	readonly onSave?: () => void;
	readonly onDiscard?: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.editorNow} data-ticket-now="">
			<span>{words}</span>
			{onSave === undefined ? null : (
				<Button data-ticket-save-anyway="" density="compact" hierarchy="tertiary" onClick={onSave}>
					{t("ticketSaveAnyway")}
				</Button>
			)}
			{/* A browser gives a page the clipboard only over https or on the own computer. */}
			{copy === undefined || !window.isSecureContext ? null : (
				<CopyButton
					copiedLabel={t("setupCopied")}
					density="compact"
					errorLabel={t("setupCopyError")}
					hierarchy="tertiary"
					value={copy}
				>
					{t("setupCopy")}
				</CopyButton>
			)}
			{onDiscard === undefined ? null : (
				<Button data-ticket-discard="" density="compact" hierarchy="tertiary" onClick={onDiscard}>
					{t("newTicketDiscard")}
				</Button>
			)}
		</div>
	);
}

/** Whether `draft` has words that a person can miss. */
export const hasWords = (draft: Draft | null): draft is Draft =>
	draft !== null && draft.text.trim() !== "" && draft.text !== draft.was;

/** What the person typed in the field `part` before it lost its control: to copy or to throw away. */
export function LockedDraft({ part }: { readonly part: string }) {
	const { t } = useMessages(messages);
	const { draft, isSending, change } = useDraft(part);
	if (!hasWords(draft)) return null;
	return (
		<>
			{isSending || draft.why === "" ? null : (
				<p className={styles.fieldError} data-ticket-error="">
					{draft.why}
				</p>
			)}
			<OtherValue
				copy={draft.text}
				onDiscard={isSending ? undefined : () => change(null)}
				words={t("ticketYourDraft", draft.text)}
			/>
		</>
	);
}
