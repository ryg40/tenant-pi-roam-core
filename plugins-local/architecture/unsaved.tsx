// What a person changed and the server does not have: a typed text from its first letter on, and a choice that was
// refused because the value had changed. It stays in the memory of the page until it is saved or discarded, also when
// its editor goes away with its row.

import { Button } from "@earendil-works/elanor-react";
import { useMessages, usePageSlot, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import { useCallback } from "react";
import { useBase } from "./base.ts";
import type { Field, RecordRow, Value } from "./core/types.ts";
import { typedValue } from "./core/values.ts";
import { messages } from "./messages.ts";
import { architecturePlugin } from "./plugin.ts";
import styles from "./unsaved.module.css";
import { ValueView } from "./value.tsx";

type Wanted =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "value"; readonly value: Value | null };

/** One change that is not saved. */
export type Unsaved = {
	readonly record: number;
	/** The name of the record, for when it is no longer there. */
	readonly name: string;
	readonly field: number;
	/** The value that the person saw. */
	readonly was: Value | null;
	readonly wanted: Wanted;
	/** Whether an editor shows it now. */
	readonly isOpen: boolean;
	readonly state:
		| { readonly kind: "typing" }
		| { readonly kind: "saving" }
		/** The value was another one than the person saw. */
		| { readonly kind: "moved" }
		| { readonly kind: "failed"; readonly text: string };
};

/** By the file: another one can have the same ids. */
const UnsavedChanges = webPlugin(architecturePlugin.name).pageSlot<readonly Unsaved[]>("unsaved", { initial: [] });

const isSame = (a: Unsaved, b: Unsaved) =>
	a.record === b.record && a.field === b.field && a.wanted.kind === b.wanted.kind;

/** The changes that are not saved, and the ways to keep, save and drop one. */
export function useUnsaved() {
	const { database, edit } = useBase();
	const { t } = useMessages(messages);
	const [all, setAll] = usePageSlot(UnsavedChanges, database);
	const put = useCallback(
		(one: Unsaved) => setAll((now) => [...now.filter((other) => !isSame(other, one)), one]),
		[setAll],
	);
	const drop = (one: Unsaved) => setAll((now) => now.filter((other) => !isSame(other, one)));
	/** Its editor goes away. */
	const leave = (one: Unsaved) =>
		setAll((now) => now.map((other) => (isSame(other, one) ? { ...other, isOpen: false } : other)));
	/** Saves `one` over the value `was`; answers whether the server has it now. */
	const save = async (field: Field, one: Unsaved, was: Value | null): Promise<boolean> => {
		const typed = one.wanted.kind === "value" ? one.wanted : typedValue(field, one.wanted.text, () => undefined);
		if (typed.kind === "wrong") {
			put({ ...one, state: { kind: "failed", text: t("wrongValue", typed.part, field.name) } });
			return false;
		}
		put({ ...one, was, state: { kind: "saving" } });
		const end = await edit(one.record, field.id, typed.value, was);
		// A person who discarded it meanwhile does not get it back.
		setAll((now) =>
			now.flatMap((other) =>
				!isSame(other, one) || other.state.kind !== "saving"
					? [other]
					: end.kind === "done"
						? []
						: [{ ...other, state: end }],
			),
		);
		return end.kind === "done";
	};
	return { all, put, drop, leave, save };
}

/** Changes a value without an editor for text: a choice, a link, a checkbox, a paste. `record` is as the person saw it. */
export function useChange(): (record: RecordRow, field: Field, value: Value | null) => void {
	const { edit, say, nameOf } = useBase();
	const { put } = useUnsaved();
	return useCallback(
		(record, { id: field }, value) => {
			const was = record.values[field] ?? null;
			void edit(record.id, field, value, was).then((end) => {
				if (end.kind === "failed") say(end.text);
				else if (end.kind === "moved")
					put({
						record: record.id,
						name: nameOf(record),
						field,
						was,
						wanted: { kind: "value", value },
						isOpen: false,
						state: end,
					});
			});
		},
		[edit, say, nameOf, put],
	);
}

/** Why `one` is not saved, with both values when another change came first, and what the person can do. */
export function Trouble({
	one,
	field,
	onSave,
	onDiscard,
}: {
	readonly one: Unsaved;
	readonly field: Field;
	readonly onSave: (was: Value | null) => void;
	readonly onDiscard: () => void;
}) {
	const { records, canEdit } = useBase();
	const { t } = useMessages(messages);
	const { state } = one;
	if (state.kind === "typing" || state.kind === "saving") return null;
	const now = records.get(one.record)?.values[field.id];
	return (
		<div className={styles.trouble} data-architecture-trouble="" role="alert">
			{state.kind === "failed" ? (
				<p className={styles.words}>{state.text}</p>
			) : (
				<div className={styles.words}>
					<p>{t("movedValue")}</p>
					<p>
						<b>{t("valueNow")}</b> <Shown field={field} value={now ?? null} />
					</p>
					<p>
						<b>{t("valueYours")}</b> <Yours field={field} one={one} />
					</p>
				</div>
			)}
			<div className={styles.buttons}>
				<Button
					density="compact"
					disabled={!canEdit}
					hierarchy="secondary"
					onClick={() => onSave(state.kind === "moved" ? (now ?? null) : one.was)}
				>
					{t(state.kind === "moved" ? "saveAnyway" : "save")}
				</Button>
				<Button density="compact" hierarchy="tertiary" onClick={onDiscard}>
					{t("discard")}
				</Button>
			</div>
		</div>
	);
}

function Shown({ field, value }: { readonly field: Field; readonly value: Value | null }) {
	const { t } = useMessages(messages);
	return value === null ? t("empty") : <ValueView field={field} isPlain value={value} />;
}

function Yours({ field, one: { wanted } }: { readonly field: Field; readonly one: Unsaved }) {
	const { t } = useMessages(messages);
	if (wanted.kind === "value") return <Shown field={field} value={wanted.value} />;
	return <span className={styles.text}>{wanted.text === "" ? t("empty") : wanted.text}</span>;
}

/** The changes that are not saved and that no editor shows. */
export function UnsavedList() {
	const { shape, records, openRecord, canEdit } = useBase();
	const { t } = useMessages(messages);
	const { all, drop, save } = useUnsaved();
	const lines = all
		.filter(({ isOpen, state }) => !isOpen && (state.kind !== "saving" || !canEdit))
		.map((one) => {
			const field = shape.fields.find(({ id }) => id === one.field);
			const isHere = field !== undefined && records.has(one.record);
			const hasTrouble = isHere && (one.state.kind === "moved" || one.state.kind === "failed");
			return (
				<section className={styles.unsaved} key={`${one.record}-${one.field}-${one.wanted.kind}`}>
					<p>{t("notSaved", field?.name ?? t("field"), one.name || t("unnamed"))}</p>
					{hasTrouble && one.state.kind === "moved" ? null : one.wanted.kind === "text" ? (
						<p className={`${styles.text} ${styles.words}`}>{one.wanted.text}</p>
					) : field === undefined ? null : (
						<Yours field={field} one={one} />
					)}
					{isHere && one.wanted.kind === "text" ? (
						<Button density="compact" hierarchy="secondary" onClick={() => openRecord(one.record)}>
							{t("openUnsaved")}
						</Button>
					) : null}
					{hasTrouble ? (
						<Trouble
							field={field}
							onDiscard={() => drop(one)}
							onSave={(was) => void save(field, one, was)}
							one={one}
						/>
					) : (
						<Button density="compact" hierarchy="tertiary" onClick={() => drop(one)}>
							{t("discard")}
						</Button>
					)}
				</section>
			);
		});
	return <div className={styles.list}>{lines}</div>;
}
