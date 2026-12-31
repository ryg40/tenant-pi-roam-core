// The panel of a record: each field with its editor, the records that link here, and the history. On a phone it takes the
// whole page.

import { IconButton } from "@earendil-works/elanor-react";
import {
	ArrowBackIcon,
	CloseIcon,
	DeleteIcon,
	ErrorLine,
	SubdirectoryArrowRightIcon,
	useAction,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useBase } from "./base.ts";
import { CellEditor } from "./cell-editor.tsx";
import type { Field, HistoryLine, RecordRow } from "./core/types.ts";
import { TYPE_ICONS } from "./grid-head.tsx";
import { messages } from "./messages.ts";
import styles from "./record-panel.module.css";
import { useChange, useUnsaved } from "./unsaved.tsx";
import { dateText, LinkChip, ValueView } from "./value.tsx";

/** The panel of the record `id`. */
export function RecordPanel({ id }: { readonly id: number }) {
	const { records, nameOf, openRecord, send, say, canEdit } = useBase();
	const { t } = useMessages(messages);
	const isNarrow = useNarrowViewport();
	const panel = useRef<HTMLElement>(null);
	const record = records.get(id);
	useEffect(() => {
		// The record that opened has the keyboard; `id` is another one after a press on a link.
		// An editor that opened with an unsaved text keeps it.
		if (id > 0 && !panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
	}, [id]);
	const name = record === undefined ? t("record") : nameOf(record) || t("unnamed");
	return (
		<aside
			aria-label={name}
			className={styles.panel}
			data-architecture-record=""
			onKeyDown={(event) => {
				if (event.key !== "Escape" || event.defaultPrevented) return;
				event.preventDefault();
				openRecord(null);
			}}
			ref={panel}
			tabIndex={-1}
		>
			<header className={styles.head}>
				{isNarrow ? (
					<IconButton aria-label={t("close")} density="default" onClick={() => openRecord(null)}>
						<ArrowBackIcon />
					</IconButton>
				) : null}
				<h2>{name}</h2>
				{record === undefined ? null : (
					<>
						<IconButton
							aria-label={t("duplicate")}
							density="default"
							disabled={!canEdit}
							onClick={async () => {
								const done = await send({ kind: "duplicate-record", record: id });
								if (done?.id != null) openRecord(done.id);
							}}
							title={t("duplicate")}
						>
							<SubdirectoryArrowRightIcon />
						</IconButton>
						<IconButton
							aria-label={t("remove")}
							density="default"
							disabled={!canEdit}
							onClick={async () => {
								const done = await send({ kind: "delete-record", records: [id] });
								if (done === undefined) return;
								openRecord(null);
								say(t("deleted", name), done.change);
							}}
							title={t("remove")}
						>
							<DeleteIcon />
						</IconButton>
					</>
				)}
				{isNarrow ? null : (
					<IconButton aria-label={t("close")} density="default" onClick={() => openRecord(null)}>
						<CloseIcon />
					</IconButton>
				)}
			</header>
			{record === undefined ? (
				<p className={styles.none}>{t("recordGone")}</p>
			) : (
				<div className={styles.body} key={id}>
					<Fields record={record} />
					<History id={id} />
				</div>
			)}
		</aside>
	);
}

/** The most fields that show without a value before the rest is folded away. */
const EMPTY_MAX = 4;

/** The fields with a value, the records that link here, and the empty fields, folded away when there are many. */
function Fields({ record }: { readonly record: RecordRow }) {
	const { shape, table } = useBase();
	const { t } = useMessages(messages);
	/** The fields that were empty as the panel opened. They keep their place: an editor must not move away. */
	const [wereEmpty] = useState(
		() => new Set(shape.fields.filter(({ id }) => record.values[id] === undefined).map(({ id }) => id)),
	);
	const { all } = useUnsaved();
	const folded = useRef<HTMLDetailsElement>(null);
	const hasUnsaved = all.some((one) => one.record === record.id && wereEmpty.has(one.field));
	useEffect(() => {
		if (hasUnsaved && folded.current !== null) folded.current.open = true;
	}, [hasUnsaved]);
	const fields = shape.fields.filter((field) => field.table === record.table);
	const empty = fields.filter(({ id }) => wereEmpty.has(id) && id !== table.primary);
	// A new record has nearly nothing: it shows all its fields to fill.
	const isFolded = empty.length > EMPTY_MAX && fields.length - empty.length > EMPTY_MAX;
	const rows = (some: readonly Field[]) =>
		some.map((field) => <FieldRow field={field} key={field.id} record={record} />);
	if (!isFolded)
		return (
			<>
				{rows(fields)}
				<LinkedHere id={record.id} />
			</>
		);
	return (
		<>
			{rows(fields.filter((field) => !empty.includes(field)))}
			<LinkedHere id={record.id} />
			<details className={styles.section} ref={folded}>
				<summary>{t("emptyFields", empty.length)}</summary>
				{rows(empty)}
			</details>
		</>
	);
}

function FieldRow({ field, record }: { readonly field: Field; readonly record: RecordRow }) {
	const { canEdit } = useBase();
	const change = useChange();
	const { all } = useUnsaved();
	const { t } = useMessages(messages);
	const box = useRef<HTMLDivElement>(null);
	const [isOpen, setIsOpen] = useState(false);
	/** A text that was typed here or in the grid and has no editor now. */
	const isWaiting = all.some(
		(one) =>
			one.record === record.id &&
			one.field === field.id &&
			one.wanted.kind === "text" &&
			!one.isOpen &&
			one.state.kind !== "saving",
	);
	if (isWaiting && !isOpen) setIsOpen(true);
	const Icon = TYPE_ICONS[field.type];
	const value = record.values[field.id];
	const isInPlace = !["select", "multi", "link", "long"].includes(field.type);
	const start = () => {
		if (field.type === "checkbox") change(record, field, value === undefined ? true : null);
		else setIsOpen(true);
	};
	return (
		<div className={styles.row}>
			<span className={styles.label}>
				<Icon />
				{field.name}
			</span>
			<div className={styles.value} data-long={field.type === "long" ? "" : undefined} ref={box}>
				{isOpen && isInPlace ? null : (
					<>
						<button
							aria-label={t("edit", field.name)}
							className={styles.press}
							disabled={!canEdit}
							onClick={start}
							type="button"
						/>
						<div className={styles.shown}>
							{value === undefined ? <span className={styles.empty}>{t("empty")}</span> : null}
							<ValueView field={field} value={value} />
						</div>
					</>
				)}
				{isOpen ? <CellEditor anchor={box} field={field} onEnd={() => setIsOpen(false)} record={record} /> : null}
			</div>
		</div>
	);
}

/** The other side of the links: which records name this one, field by field. */
function LinkedHere({ id }: { readonly id: number }) {
	const { records, shape } = useBase();
	const { t } = useMessages(messages);
	const sides = useMemo(
		() =>
			shape.fields.flatMap((field) => {
				if (field.type !== "link") return [];
				const from = [...records.values()].filter((one) => {
					const to = one.values[field.id];
					return typeof to === "object" && to.includes(id);
				});
				return from.length === 0 ? [] : [{ field, from }];
			}),
		[records, shape, id],
	);
	if (sides.length === 0) return null;
	return (
		<section className={styles.section}>
			<h3>{t("links")}</h3>
			{sides.map(({ field, from }) => (
				<div className={styles.side} key={field.id}>
					<span className={styles.label}>{field.inverse || t("linkedFrom", field.name)}</span>
					<div className={styles.chips}>
						{from.map((record) => (
							<LinkChip isPlain={false} key={record.id} to={record.id} />
						))}
					</div>
				</div>
			))}
		</section>
	);
}

function History({ id }: { readonly id: number }) {
	const { desk, change, shape } = useBase();
	const { t } = useMessages(messages);
	const [isOpen, setIsOpen] = useState(false);
	const [lines, setLines] = useState<readonly HistoryLine[]>();
	const action = useAction(desk);
	const read = useEffectEvent(() => action.overlap((ctx) => desk.plain.history({ record: id }, ctx)));
	// biome-ignore lint/correctness/useExhaustiveDependencies: each change can add a line to the history
	useEffect(() => {
		if (!isOpen) return;
		let isCurrent = true;
		void read().then((answer) => {
			if (isCurrent && answer.kind === "done") setLines(answer.value);
		});
		return () => {
			isCurrent = false;
		};
	}, [isOpen, id, change]);
	return (
		<details className={styles.section} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
			<summary>{t("history")}</summary>
			{action.error === undefined ? null : <ErrorLine text={action.error} />}
			{lines?.length === 0 ? <p className={styles.none}>{t("noHistory")}</p> : null}
			<ol className={styles.history}>
				{lines?.map((line, index) => {
					const field = shape.fields.find((one) => one.id === line.field);
					return (
						// A change has more than one line, and a line never moves inside its change.
						<li key={`${line.id}-${line.field}-${index}`}>
							<span className={styles.when}>
								{dateText(line.at)} · {line.who}
							</span>
							{field === undefined ? (
								<span>{t("action", line.action, line.subject)}</span>
							) : (
								<div className={styles.step}>
									<span className={styles.label}>{field.name}</span>
									{line.before === null ? <span className={styles.empty}>{t("empty")}</span> : null}
									<ValueView field={field} isPlain value={line.before ?? undefined} />
									<span aria-hidden="true">→</span>
									{line.after === null ? <span className={styles.empty}>{t("empty")}</span> : null}
									<ValueView field={field} isPlain value={line.after ?? undefined} />
								</div>
							)}
						</li>
					);
				})}
			</ol>
		</details>
	);
}
