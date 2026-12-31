// The forms in the sheets of the page: a name for a view or a table, and a field with its type and options.

import { Button, Field as FormField, IconButton, Input } from "@earendil-works/elanor-react";
import { AddIcon, CloseIcon, SheetFrame, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, type ReactNode, useState } from "react";
import { useBase } from "./base.ts";
import type { NewOption } from "./core/edit.ts";
import { COLORS, type Color, FIELD_TYPES, type Field, type FieldType, NAME_MAX, sameOptions } from "./core/types.ts";
import styles from "./forms.module.css";
import { withColumn } from "./grid-head.tsx";
import { messages } from "./messages.ts";
import { Pill } from "./value.tsx";

function Sheet({
	title,
	act,
	canAct,
	onAct,
	onClose,
	children,
}: {
	readonly title: string;
	readonly act: string;
	readonly canAct: boolean;
	readonly onAct: () => void;
	readonly onClose: () => void;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (canAct) onAct();
	};
	return (
		<SheetFrame onClose={onClose} title={title}>
			<form className={styles.form} data-tenant-page="" onSubmit={submit}>
				{children}
				<div className={styles.buttons}>
					<Button hierarchy="tertiary" onClick={onClose}>
						{t("cancel")}
					</Button>
					<Button disabled={!canAct} hierarchy="primary" type="submit">
						{act}
					</Button>
				</div>
			</form>
		</SheetFrame>
	);
}

/** Asks for one name. `onName` answers whether the form is done with. */
export function NameSheet({
	title,
	act,
	name,
	onName,
	onClose,
}: {
	readonly title: string;
	readonly act: string;
	readonly name: string;
	readonly onName: (name: string) => Promise<boolean>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [text, setText] = useState(name);
	return (
		<Sheet
			act={act}
			canAct={text.trim() !== ""}
			onAct={async () => {
				if (await onName(text.trim())) onClose();
			}}
			onClose={onClose}
			title={title}
		>
			<FormField.Root>
				<FormField.Label>{t("name")}</FormField.Label>
				<Input autoFocus maxLength={NAME_MAX} onValueChange={setText} value={text} />
			</FormField.Root>
		</Sheet>
	);
}

/** Adds a field, or changes the name and the options of `opened`. */
export function FieldSheet({
	field: opened,
	onClose,
}: {
	readonly field: Field | undefined;
	readonly onClose: () => void;
}) {
	const { table, view, shape, send, setConfig } = useBase();
	const { t } = useMessages(messages);
	/** The field as the person found it: only what differs from it is sent. */
	const [field] = useState(opened);
	const [name, setName] = useState(field?.name ?? "");
	const [type, setType] = useState<FieldType>(field?.type ?? "text");
	const [target, setTarget] = useState(field?.target ?? table.id);
	const [inverse, setInverse] = useState(field?.inverse ?? "");
	const [options, setOptions] = useState<readonly NewOption[]>(field?.options ?? []);
	const hasOptions = type === "select" || type === "multi";
	const save = async () => {
		const wanted = hasOptions ? options.filter((option) => option.name.trim() !== "") : [];
		if (field === undefined) {
			const done = await send({
				kind: "add-field",
				field: {
					table: table.id,
					name,
					type,
					options: [...wanted],
					target: type === "link" ? target : null,
					inverse,
				},
			});
			if (done?.id == null) return;
			setConfig(withColumn(view.config, done.id, { hidden: false }));
		} else {
			const next = {
				...(name === field.name ? {} : { name }),
				...(inverse === field.inverse ? {} : { inverse }),
				...(sameOptions(wanted, field.options) ? {} : { options: { from: [...field.options], to: [...wanted] } }),
			};
			if (
				Object.keys(next).length > 0 &&
				(await send({ kind: "change-field", field: field.id, ...next })) === undefined
			)
				return;
		}
		onClose();
	};
	return (
		<Sheet
			act={t(field === undefined ? "create" : "save")}
			canAct={name.trim() !== ""}
			onAct={() => void save()}
			onClose={onClose}
			title={t(field === undefined ? "newField" : "editField")}
		>
			<FormField.Root>
				<FormField.Label>{t("name")}</FormField.Label>
				<Input autoFocus maxLength={NAME_MAX} onValueChange={setName} value={name} />
			</FormField.Root>
			{field === undefined ? (
				<label className={styles.pick}>
					<span>{t("fieldType")}</span>
					<select
						onChange={(event) => setType(FIELD_TYPES.find((one) => one === event.currentTarget.value) ?? "text")}
						value={type}
					>
						{FIELD_TYPES.map((one) => (
							<option key={one} value={one}>
								{t("type", one)}
							</option>
						))}
					</select>
				</label>
			) : null}
			{type === "link" && field === undefined ? (
				<label className={styles.pick}>
					<span>{t("target")}</span>
					<select onChange={(event) => setTarget(Number(event.currentTarget.value))} value={target}>
						{shape.tables.map((one) => (
							<option key={one.id} value={one.id}>
								{one.name}
							</option>
						))}
					</select>
				</label>
			) : null}
			{type === "link" ? (
				<FormField.Root>
					<FormField.Label>{t("inverse")}</FormField.Label>
					<Input maxLength={NAME_MAX} onValueChange={setInverse} value={inverse} />
					<FormField.Description>{t("inverseHint")}</FormField.Description>
				</FormField.Root>
			) : null}
			{hasOptions ? <Options onChange={setOptions} options={options} /> : null}
		</Sheet>
	);
}

function Options({
	options,
	onChange,
}: {
	readonly options: readonly NewOption[];
	readonly onChange: (options: readonly NewOption[]) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<fieldset className={styles.options}>
			<legend>{t("options")}</legend>
			{options.map((option, index) => (
				// A new option has no id yet; its place is what it is.
				// biome-ignore lint/suspicious/noArrayIndexKey: see above
				<div className={styles.option} key={index}>
					<span className={styles.color}>
						<Pill option={{ name: "●", color: option.color }} />
						<select
							aria-label={t("color", option.name)}
							onChange={(event) => {
								const color: Color = COLORS.find((one) => one === event.currentTarget.value) ?? "gray";
								onChange(options.with(index, { ...option, color }));
							}}
							value={option.color}
						>
							{COLORS.map((color) => (
								<option key={color} value={color}>
									{t("colorName", color)}
								</option>
							))}
						</select>
					</span>
					<Input
						aria-label={t("option")}
						maxLength={NAME_MAX}
						onValueChange={(name) => onChange(options.with(index, { ...option, name }))}
						value={option.name}
					/>
					<IconButton
						aria-label={t("removeOption", option.name)}
						onClick={() => onChange(options.toSpliced(index, 1))}
					>
						<CloseIcon />
					</IconButton>
				</div>
			))}
			<Button
				density="compact"
				hierarchy="tertiary"
				iconStart={<AddIcon />}
				onClick={() =>
					onChange([...options, { id: null, name: "", color: COLORS[options.length % COLORS.length]! }])
				}
			>
				{t("addOption")}
			</Button>
			<p>{t("optionHint")}</p>
		</fieldset>
	);
}
