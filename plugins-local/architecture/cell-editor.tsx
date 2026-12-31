// The editor of one value, by the type of its field: a line in place for a text, a number, a date and an address, and a
// popup for a long text, options and links. It tells its end once, with the way in which it ended.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type RefObject, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Anchored } from "./anchored.tsx";
import { hiddenLinks, useBase } from "./base.ts";
import styles from "./cell-editor.module.css";
import { ChoiceList } from "./choice-list.tsx";
import type { Field, RecordRow, Value } from "./core/types.ts";
import { optionOf, recordMeant, typedValue, unclearRecords } from "./core/values.ts";
import { messages } from "./messages.ts";
import { Trouble, type Unsaved, useChange, useUnsaved } from "./unsaved.tsx";
import { Pill } from "./value.tsx";

/** Where the mark goes after an edit. `away`: it stays, and the focus is somewhere else already. */
export type After = "stay" | "away" | "down" | "next" | "before";

type EditorProps = {
	readonly record: RecordRow;
	readonly field: Field;
	/** The first letter that was typed on the cell: it replaces the text that was there. */
	readonly initial?: string | undefined;
	readonly anchor: RefObject<HTMLElement | null>;
	readonly onEnd: (after: After) => void;
};

/** The editor for the type of `field`. */
export function CellEditor(props: EditorProps) {
	switch (props.field.type) {
		case "select":
		case "multi":
			return <OptionEditor {...props} />;
		case "link":
			return <LinkEditor {...props} />;
		case "long":
			return <LongEditor {...props} />;
		default:
			return <LineEditor {...props} />;
	}
}

/** A typed text until the server has it or the person drops it: the editor stays open until then. */
function useTextEditor({ record, field, initial, onEnd }: EditorProps) {
	const { nameOf } = useBase();
	const { all, put, drop, leave, save } = useUnsaved();
	const kept = all.find((one) => one.record === record.id && one.field === field.id && one.wanted.kind === "text");
	/** The value as the editor opened, or as it was when a text that is kept was typed. */
	const [opening] = useState(kept === undefined ? (record.values[field.id] ?? null) : kept.was);
	const was = kept === undefined ? opening : kept.was;
	const before = was === null ? "" : field.type === "date" ? String(was).slice(0, 10) : String(was);
	const [text, setText] = useState(kept?.wanted.kind === "text" ? kept.wanted.text : (initial ?? before));
	const one = (typed: string): Unsaved => ({
		record: record.id,
		name: nameOf(record),
		field: field.id,
		was,
		wanted: { kind: "text", text: typed },
		isOpen: true,
		state: { kind: "typing" },
	});
	const opened = useEffectEvent(() => {
		if (kept !== undefined) put({ ...kept, isOpen: true });
		else if (text !== before) put(one(text));
	});
	const closed = useEffectEvent(() => leave(one(text)));
	const isHere = useRef(false);
	useLayoutEffect(() => {
		isHere.current = true;
		opened();
		return () => {
			isHere.current = false;
			closed();
		};
	}, []);
	const ended = useRef(false);
	const after = useRef<After>("stay");
	const finish = () => {
		if (ended.current || !isHere.current) return;
		ended.current = true;
		onEnd(after.current);
	};
	const saveOver = async (over: Value | null) => {
		if (await save(field, one(text), over)) finish();
	};
	return {
		text,
		type: (typed: string) => {
			setText(typed);
			if (typed === before) drop(one(typed));
			else put(one(typed));
		},
		/** Saves a text that was changed; an untouched one is never written. */
		end: (to: After) => {
			after.current = to;
			if (ended.current || kept?.state.kind === "saving") return;
			if (text === before) finish();
			else void saveOver(was);
		},
		/** The focus went away. A text that was refused waits for the person. */
		blur: () => {
			after.current = "away";
			if (ended.current) return;
			if (text === before) finish();
			else if (kept === undefined || kept.state.kind === "typing") void saveOver(was);
		},
		cancel: () => {
			drop(one(text));
			after.current = "stay";
			finish();
		},
		/** The popup closed by itself: the text is saved without it. */
		close: () => {
			if (text !== before && kept?.state.kind !== "saving") void save(field, one(text), was);
			after.current = "stay";
			finish();
		},
		isSaving: kept?.state.kind === "saving",
		trouble:
			kept === undefined ? null : (
				<Trouble
					field={field}
					onDiscard={() => {
						drop(kept);
						after.current = "stay";
						finish();
					}}
					onSave={(over) => {
						after.current = "stay";
						void saveOver(over);
					}}
					one={kept}
				/>
			),
	};
}

function LineEditor(props: EditorProps) {
	const { field } = props;
	const { t } = useMessages(messages);
	const editor = useTextEditor(props);
	const { text } = editor;
	return (
		<>
			<input
				aria-label={t("edit", field.name)}
				// biome-ignore lint/a11y/noAutofocus: it is the cell that the person started to change
				autoFocus
				className={styles.line}
				data-type={field.type}
				inputMode={field.type === "number" ? "decimal" : field.type === "url" ? "url" : undefined}
				onBlur={editor.blur}
				onChange={(event) => editor.type(event.currentTarget.value)}
				onFocus={({ currentTarget }) => {
					// The next letter goes behind the first one, which opened the editor. A date field has no such place.
					if (field.type !== "date") currentTarget.setSelectionRange(text.length, text.length);
				}}
				onKeyDown={(event) => endOn(event, editor)}
				readOnly={editor.isSaving}
				type={field.type === "date" ? "date" : "text"}
				value={text}
			/>
			{editor.trouble}
		</>
	);
}

function LongEditor(props: EditorProps) {
	const { field, anchor } = props;
	const { t } = useMessages(messages);
	const editor = useTextEditor(props);
	const { text } = editor;
	return (
		<Anchored anchor={anchor} label={t("edit", field.name)} onClose={editor.close}>
			<textarea
				aria-label={t("edit", field.name)}
				// biome-ignore lint/a11y/noAutofocus: it is the cell that the person started to change
				autoFocus
				className={styles.long}
				onChange={(event) => editor.type(event.currentTarget.value)}
				onFocus={(event) => event.currentTarget.setSelectionRange(text.length, text.length)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" || !event.shiftKey) endOn(event, editor);
				}}
				readOnly={editor.isSaving}
				value={text}
			/>
			{editor.trouble}
		</Anchored>
	);
}

/** Enter and Tab save, Escape leaves the value as it was. */
function endOn(
	event: KeyboardEvent,
	{ end, cancel }: { readonly end: (after: After) => void; readonly cancel: () => void },
): void {
	if (event.nativeEvent.isComposing) return;
	const after =
		event.key === "Enter" ? "down" : event.key === "Tab" ? (event.shiftKey ? "before" : "next") : undefined;
	if (after === undefined && event.key !== "Escape") return;
	event.preventDefault();
	event.stopPropagation();
	if (after === undefined) cancel();
	else end(after);
}

function OptionEditor({ record, field, initial, anchor, onEnd }: EditorProps) {
	const { send } = useBase();
	const change = useChange();
	const { t } = useMessages(messages);
	const value = record.values[field.id];
	// Without the options that were taken out of the field: a save with one of them is refused.
	const chosen = (value === undefined ? [] : typeof value === "object" ? value : [Number(value)]).filter(
		(id) => optionOf(field, id) !== undefined,
	);
	const pick = (id: number) => {
		if (field.type === "select") {
			change(record, field, chosen.includes(id) ? null : id);
			onEnd("stay");
		} else change(record, field, toggled(chosen, id));
	};
	return (
		<Anchored anchor={anchor} label={t("edit", field.name)} onClose={() => onEnd("stay")}>
			<ChoiceList
				choices={field.options.map((option) => ({
					id: option.id,
					text: option.name,
					view: <Pill option={option} />,
				}))}
				chosen={chosen}
				initial={initial ?? ""}
				label={field.name}
				onCreate={async (name) => {
					const done = await send({ kind: "add-option", field: field.id, name });
					if (done?.id != null) pick(done.id);
				}}
				onPick={pick}
				placeholder={t("find")}
			/>
		</Anchored>
	);
}

function LinkEditor({ record, field, initial, anchor, onEnd }: EditorProps) {
	const { records, nameOf } = useBase();
	const change = useChange();
	const { t } = useMessages(messages);
	const value = record.values[field.id];
	const chosen = typeof value === "object" ? value : [];
	/** What was linked as the list opened stands first. It stays so: an entry must not move away under the pointer. */
	const [first] = useState(chosen);
	const choices = useMemo(() => {
		const all = [...records.values()].filter((one) => one.table === field.target);
		const shownName = (one: RecordRow) => nameOf(one) || t("unnamed");
		// With the record itself: a typed text can mean it too.
		const unclear = unclearRecords(all, shownName);
		return all
			.filter((one) => one.id !== record.id)
			.map((one) => {
				const name = shownName(one);
				if (!unclear.has(one.id)) return { id: one.id, text: name, view: name };
				const text = `${name} (${one.key})`;
				return { id: one.id, text, view: <span className={styles.twin}>{text}</span> };
			})
			.sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id)) || a.text.localeCompare(b.text));
	}, [records, nameOf, t, first, field.target, record.id]);
	return (
		<Anchored anchor={anchor} label={t("edit", field.name)} onClose={() => onEnd("stay")}>
			<ChoiceList
				choices={choices}
				chosen={chosen}
				initial={initial ?? ""}
				label={field.name}
				onPick={(id) => change(record, field, toggled(chosen, id))}
				placeholder={t("findRecord")}
			/>
		</Anchored>
	);
}

function toggled(all: readonly (number | string)[], id: number): Value | null {
	const next = all.includes(id) ? all.filter((one) => one !== id) : [...all, id];
	return next.length === 0 ? null : next;
}

/** The value of a pasted or typed text for a cell, by the names and the keys of the records that a link can name. */
export function useTyped(): (field: Field, record: RecordRow, text: string) => ReturnType<typeof typedValue> {
	const { records, nameOf } = useBase();
	return (field, record, text) => {
		const all = [...records.values()].filter(({ table }) => table === field.target);
		const typed = typedValue(field, text, (name) => recordMeant(all, nameOf, name));
		if (typed.kind === "wrong" || field.type !== "link" || typeof typed.value !== "object") return typed;
		const kept = [...(typed.value ?? []), ...hiddenLinks(record.values[field.id], records)];
		return { kind: "value", value: kept.length === 0 ? null : kept };
	};
}
