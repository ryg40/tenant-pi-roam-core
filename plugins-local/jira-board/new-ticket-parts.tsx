// The parts that all fields of the dialog "New ticket" are made of: a field with its label, and a choice in a list.

import { Dropdown, Field } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { FaultKind } from "./entered.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import styles from "./new-ticket.module.css";
import type { JiraT } from "./use-write.ts";

/** A field with its label. `name` is what `focusField` finds it by; `fault`: why it stopped the last press. */
export function NewField({
	name,
	label,
	needed = false,
	fault,
	hint,
	wide = false,
	children,
}: {
	readonly name: string;
	readonly label: string;
	readonly needed?: boolean;
	readonly fault?: FaultKind;
	readonly hint?: string;
	/** Takes the whole row, not half of it. */
	readonly wide?: boolean;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const wrong = fault === undefined ? undefined : wordsFor(fault, t);
	return (
		<Field.Root className={styles.field} data-jb-new-field={name} data-wide={wide || undefined} invalid={!!fault}>
			<Field.Label className={styles.label}>
				{label}
				{needed ? <span className={styles.needed}> {t("newTicketNeeded")}</span> : null}
			</Field.Label>
			{children}
			{hint === undefined || hint === "" ? null : (
				<Field.Description className={styles.hint}>{hint}</Field.Description>
			)}
			{wrong === undefined ? null : <Field.Description className={styles.wrong}>{wrong}</Field.Description>}
		</Field.Root>
	);
}

/** What stands below a field that stopped the press; `undefined`: its label and the list of all say it already. */
export function wordsFor(fault: FaultKind, t: JiraT): string | undefined {
	switch (fault) {
		case "number":
			return t("newTicketWrongNumber");
		case "date":
			return t("newTicketWrongDate");
		case "key":
			return t("newTicketWrongKey");
		case "gone":
			return t("newTicketGone");
		case "needed":
		case "cannot":
			return undefined;
	}
}

/** Brings the focus to the field `name` of `form`. */
export function focusField(form: HTMLFormElement, name: string): void {
	form
		.querySelector<HTMLElement>(
			`[data-jb-new-field="${CSS.escape(name)}"] :is(input:not([aria-hidden="true"]), textarea, button, a)`,
		)
		?.focus();
}

/** One line of a list. */
export type Option = { readonly id: string; readonly label: ReactNode };

const NONE = "";

/** The button with the chosen value, and the list. The children are what the button shows. */
type ChoiceProps = {
	readonly options: readonly Option[];
	readonly disabled: boolean;
	/** What is chosen, for a reader of the screen. */
	readonly label?: string;
	/** Hears when the list opens and closes. */
	readonly onOpen?: (isOpen: boolean) => void;
	/** The name of an attribute of the button. */
	readonly mark: string;
	readonly children: ReactNode;
};

/** One choice out of a list. */
export function PickOne({
	value,
	none,
	onPick,
	onOpen,
	...rest
}: ChoiceProps & {
	/** `null`: nothing is chosen. */
	readonly value: string | null;
	/** The words of the first line, which chooses nothing. Without it a chosen value can only change. */
	readonly none?: string;
	readonly onPick: (id: string | null) => void;
}) {
	return (
		<Dropdown.Root<string>
			onOpenChange={onOpen}
			onValueChange={(next) => {
				if (next !== null) onPick(next === NONE ? null : next);
			}}
			value={value ?? NONE}
		>
			<ChoiceList {...rest} none={none} />
		</Dropdown.Root>
	);
}

/** Several choices out of a list. */
export function PickSome({
	value,
	onPick,
	onOpen,
	...rest
}: ChoiceProps & { readonly value: readonly string[]; readonly onPick: (ids: readonly string[]) => void }) {
	return (
		<Dropdown.Root<string, true> multiple onOpenChange={onOpen} onValueChange={onPick} value={[...value]}>
			<ChoiceList {...rest} />
		</Dropdown.Root>
	);
}

function ChoiceList({
	options,
	none,
	disabled,
	label,
	mark,
	children,
}: Omit<ChoiceProps, "onOpen"> & { readonly none?: string }) {
	return (
		<>
			<Dropdown.Trigger
				aria-label={label}
				className={styles.selectTrigger}
				density="compact"
				disabled={disabled}
				{...{ [`data-jb-new-${mark}`]: "" }}
			>
				<Dropdown.Value className={styles.selectValue}>{children}</Dropdown.Value>
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner align="start" sideOffset={4}>
					<Dropdown.Popup className={`${look.above} ${styles.selectPopup}`}>
						<Dropdown.List>
							{none === undefined ? null : (
								<Dropdown.Item value={NONE}>
									<Dropdown.ItemText>
										<span className={styles.mutedText}>{none}</span>
									</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							)}
							{options.map(({ id, label }) => (
								<Dropdown.Item key={id} value={id}>
									<Dropdown.ItemText>{label}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</>
	);
}
