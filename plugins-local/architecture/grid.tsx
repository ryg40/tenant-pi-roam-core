// The grid of a view: a head and a first column that stay, the lines that show, and one marked cell that the keyboard
// moves and changes as in a spreadsheet.

// biome-ignore-all lint/a11y/useSemanticElements: a table of HTML cannot leave out the rows that do not show
// biome-ignore-all lint/a11y/useFocusableInteractive: the grid has the focus and names the marked cell

import { AddIcon, OpenInFullIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type ClipboardEvent,
	type CSSProperties,
	type KeyboardEvent,
	memo,
	type RefObject,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useBase } from "./base.ts";
import { type After, CellEditor, useTyped } from "./cell-editor.tsx";
import { shownFields } from "./core/csv.ts";
import { type Field, type RecordRow, type Value, WIDTHS } from "./core/types.ts";
import { textOf } from "./core/values.ts";
import styles from "./grid.module.css";
import { GridHead } from "./grid-head.tsx";
import { GroupHead } from "./group-head.tsx";
import { messages } from "./messages.ts";
import { type Heights, type Line, type Lines, linesBetween } from "./rows.ts";
import { useChange } from "./unsaved.tsx";
import { useWindow } from "./use-window.ts";
import { ValueView } from "./value.tsx";

/** The heights of the lines, as in `grid.module.css`. */
export const GRID_HEIGHTS: Heights = { group: 44, record: 34, add: 34 };

/** The height of the head and the width of the column with the numbers. */
const HEAD = 36;
const NUMBERS = 64;

type Cell = { readonly record: number; readonly field: number };

/** The grid. */
export function Grid({
	lines: { lines, height },
	onAdd,
	onFold,
}: {
	readonly lines: Lines;
	readonly onAdd: (group: Value | null) => Promise<number | undefined>;
	readonly onFold: (id: string) => void;
}) {
	const base = useBase();
	const { view, fields, canEdit, say, names, openRecord, records } = base;
	const { t } = useMessages(messages);
	const box = useRef<HTMLDivElement>(null);
	const editing = useRef<HTMLDivElement>(null);
	const { from, to } = useWindow(box);
	const [marked, setMarked] = useState<Cell>();
	const [open, setOpen] = useState<{ readonly initial: string | undefined }>();
	const [widths, setWidths] = useState<{ readonly field: number; readonly width: number }>();
	const typed = useTyped();
	const change = useChange();

	const shown = shownFields(view, fields);
	const widthOf = (field: number) =>
		widths?.field === field
			? widths.width
			: Math.max(WIDTHS.least, view.config.columns.find((column) => column.field === field)?.width ?? 0);
	const columns = shown.map((field) => ({ field, width: widthOf(field.id) }));
	const width = NUMBERS + columns.reduce((sum, column) => sum + column.width, 0) + 48;
	const rows = lines.flatMap((line) => (line.kind === "record" ? [line] : []));
	const row = marked === undefined ? -1 : rows.findIndex(({ record }) => record.id === marked.record);
	const column = marked === undefined ? -1 : shown.findIndex(({ id }) => id === marked.field);
	const record = rows[row]?.record;
	const field = shown[column];

	const mark = useCallback((next: Cell) => {
		setMarked(next);
		setOpen(undefined);
	}, []);
	const editCell = useCallback((next: Cell) => {
		setMarked(next);
		setOpen({ initial: undefined });
	}, []);

	/** Marks the cell this many rows and fields away, and shows it. */
	const move = (down: number, right: number) => {
		const line = rows[Math.max(0, Math.min(rows.length - 1, row + down))];
		const at = Math.max(0, Math.min(shown.length - 1, column + right));
		if (line === undefined || shown[at] === undefined) return;
		mark({ record: line.record.id, field: shown[at].id });
		const element = box.current;
		if (element === null) return;
		const [top, bottom] = [line.top, line.top + GRID_HEIGHTS.record + HEAD];
		if (top < element.scrollTop) element.scrollTop = top;
		else if (bottom > element.scrollTop + element.clientHeight - 16)
			element.scrollTop = bottom - element.clientHeight + 16;
		// The first field stays in its place.
		if (at === 0) return;
		const start = columns.slice(0, at).reduce((sum, one) => sum + one.width, NUMBERS);
		const stays = NUMBERS + (columns[0]?.width ?? 0);
		if (start - element.scrollLeft < stays) element.scrollLeft = start - stays;
		else if (start + columns[at]!.width > element.scrollLeft + element.clientWidth)
			element.scrollLeft = start + columns[at]!.width - element.clientWidth;
	};

	const ended = useCallback((after: After) => {
		setOpen(undefined);
		if (after !== "away") box.current?.focus({ preventScroll: true });
		pending.current = after;
	}, []);
	/** The move after an edit, done once the grid is drawn without the editor. */
	const pending = useRef<After>("stay");
	useLayoutEffect(() => {
		const after = pending.current;
		pending.current = "stay";
		if (open !== undefined || after === "stay" || after === "away") return;
		move(after === "down" ? 1 : 0, after === "next" ? 1 : after === "before" ? -1 : 0);
	});

	/** Whether the open editor had its row. A new record has none until the page has read it. */
	const wasDrawn = useRef(false);
	useLayoutEffect(() => {
		if (open !== undefined && row < 0 && wasDrawn.current) setOpen(undefined);
		wasDrawn.current = open !== undefined && row >= 0;
	}, [open, row]);

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.target !== box.current || event.nativeEvent.isComposing) return;
		const moves: Readonly<Record<string, readonly [number, number]>> = {
			ArrowDown: [1, 0],
			ArrowUp: [-1, 0],
			ArrowRight: [0, 1],
			ArrowLeft: [0, -1],
			PageDown: [Math.floor(((box.current?.clientHeight ?? 0) - HEAD) / GRID_HEIGHTS.record) - 1, 0],
			PageUp: [1 - Math.floor(((box.current?.clientHeight ?? 0) - HEAD) / GRID_HEIGHTS.record), 0],
			Home: [event.ctrlKey ? -rows.length : 0, -shown.length],
			End: [event.ctrlKey ? rows.length : 0, shown.length],
		};
		const by = moves[event.key];
		if (by !== undefined && !event.altKey && !event.metaKey) {
			event.preventDefault();
			if (marked === undefined || row < 0) move(0, 0);
			else move(by[0], by[1]);
			return;
		}
		if (record === undefined || field === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key === "Tab") {
			const next = column + (event.shiftKey ? -1 : 1);
			// At the edge of a row, Tab leaves the grid.
			if (next < 0 || next >= shown.length) return;
			event.preventDefault();
			move(0, event.shiftKey ? -1 : 1);
		} else if (event.key === "Escape") setMarked(undefined);
		else if (event.key === " " && field.type !== "checkbox") {
			event.preventDefault();
			openRecord(record.id);
		} else if (!canEdit) return;
		else if (event.key === "Enter" || event.key === "F2" || event.key === " ") {
			event.preventDefault();
			if (field.type === "checkbox") toggle(record, field);
			else setOpen({ initial: undefined });
		} else if (event.key === "Backspace" || event.key === "Delete") {
			event.preventDefault();
			if (record.values[field.id] !== undefined) change(record, field, null);
		} else if (event.key.length === 1 && field.type !== "checkbox") {
			event.preventDefault();
			setOpen({ initial: field.type === "date" ? undefined : event.key });
		}
	};
	const toggle = useCallback(
		(of: RecordRow, one: Field) => change(of, one, of.values[one.id] === undefined ? true : null),
		[change],
	);

	const onCopy = (event: ClipboardEvent) => {
		if (event.target !== box.current || record === undefined || field === undefined) return;
		event.preventDefault();
		event.clipboardData.setData("text/plain", textOf(field, record.values[field.id], names));
		say(t("copied"));
	};
	const onPaste = (event: ClipboardEvent) => {
		if (event.target !== box.current || record === undefined || field === undefined || !canEdit) return;
		event.preventDefault();
		const value = typed(field, record, event.clipboardData.getData("text/plain"));
		if (value.kind === "wrong") say(t(value.why === "twice" ? "sameName" : "wrongValue", value.part, field.name));
		else change(record, field, value.value);
	};

	const addTo = async (group: Value | null) => {
		const added = await onAdd(group);
		const [first] = shown;
		if (added !== undefined && first !== undefined) editCell({ record: added, field: first.id });
	};

	const drawn = linesBetween(lines, from - HEAD, to);
	// The marked line stays drawn, so an editor does not go away when its line scrolls out.
	const kept = rows[row];
	const all = kept === undefined || drawn.includes(kept) ? drawn : [...drawn, kept];
	return (
		// The cells are read by their row and column; the focus stays on the grid, which is the pattern of a grid that
		// draws only a part of its rows.
		<div
			aria-activedescendant={record === undefined || field === undefined ? undefined : `c${record.id}-${field.id}`}
			aria-colcount={shown.length + 1}
			aria-label={t("grid", view.name)}
			aria-rowcount={rows.length + 1}
			className={styles.box}
			data-architecture-grid=""
			onCopy={onCopy}
			onFocus={(event) => {
				if (event.target === box.current && marked === undefined && rows[0] && shown[0])
					setMarked({ record: rows[0].record.id, field: shown[0].id });
			}}
			onKeyDown={onKeyDown}
			onPaste={onPaste}
			ref={box}
			role="grid"
			tabIndex={0}
		>
			<div className={styles.content} style={{ height: height + HEAD + 24, minWidth: width }}>
				<GridHead
					columns={columns}
					onWidth={(id, next, isEnd) => {
						if (!isEnd) return setWidths({ field: id, width: next });
						base.setConfig({
							...view.config,
							columns: view.config.columns.map((one) => (one.field === id ? { ...one, width: next } : one)),
						});
						setWidths(undefined);
					}}
				/>
				<div className={styles.lines} role="rowgroup">
					{all.map((line) =>
						line.kind === "record" ? (
							<RecordLine
								columns={columns}
								editing={editing}
								initial={line.record.id === marked?.record ? open?.initial : undefined}
								isOpen={line.record.id === marked?.record && open !== undefined}
								key={line.id}
								line={line}
								markedField={line.record.id === marked?.record ? marked.field : undefined}
								onEdit={editCell}
								onEnd={ended}
								onMark={mark}
								onToggle={toggle}
								records={records}
								shape={base.shape}
								stamp={columns.map((one) => `${one.field.id}:${one.width}`).join()}
								canEdit={canEdit}
							/>
						) : line.kind === "group" ? (
							<GroupHead key={line.id} line={line} onFold={onFold} top={line.top} />
						) : (
							<div className={styles.add} key={line.id} style={{ transform: `translateY(${line.top}px)` }}>
								<button
									aria-label={t("addRecord")}
									disabled={!canEdit}
									onClick={() => void addTo(line.value)}
									type="button"
								>
									<AddIcon />
								</button>
							</div>
						),
					)}
				</div>
			</div>
		</div>
	);
}

type LineProps = {
	readonly line: Extract<Line, { kind: "record" }>;
	readonly columns: readonly { readonly field: Field; readonly width: number }[];
	readonly markedField: number | undefined;
	readonly isOpen: boolean;
	readonly initial: string | undefined;
	readonly canEdit: boolean;
	readonly editing: RefObject<HTMLDivElement | null>;
	readonly onMark: (cell: Cell) => void;
	readonly onEdit: (cell: Cell) => void;
	readonly onToggle: (record: RecordRow, field: Field) => void;
	readonly onEnd: (after: After) => void;
	/** What the names in the cells come from. */
	readonly records: ReadonlyMap<number, RecordRow>;
	readonly shape: unknown;
	/** The fields and widths of `columns`, which are new objects at each drawing. */
	readonly stamp: string;
};

/** One record. While the grid scrolls, a line that is drawn already is not drawn again. */
const RecordLine = memo(
	function RecordLine(props: LineProps) {
		const { line, columns, markedField, isOpen, initial, canEdit, editing, onMark, onEdit, onToggle, onEnd } = props;
		const { record, n, top } = line;
		const { nameOf, openRecord } = useBase();
		const { t } = useMessages(messages);
		return (
			<div
				aria-rowindex={n + 1}
				className={styles.record}
				data-marked={markedField === undefined ? undefined : ""}
				role="row"
				style={{ transform: `translateY(${top}px)` }}
			>
				<div className={styles.number} role="rowheader">
					<span>{n}</span>
					<button
						aria-label={t("openRecord", nameOf(record) || t("unnamed"))}
						onClick={() => openRecord(record.id)}
						tabIndex={-1}
						type="button"
					>
						<OpenInFullIcon />
					</button>
				</div>
				{columns.map(({ field, width }, index) => {
					const isMarked = markedField === field.id;
					const cell = { record: record.id, field: field.id };
					return (
						// biome-ignore lint/a11y/useKeyWithClickEvents: the grid has the keys
						<div
							aria-colindex={index + 2}
							aria-selected={isMarked}
							className={styles.cell}
							data-first={index === 0 ? "" : undefined}
							data-marked={isMarked ? "" : undefined}
							data-type={field.type}
							id={`c${record.id}-${field.id}`}
							key={field.id}
							onClick={() => {
								if (isMarked && isOpen) return;
								if (canEdit && field.type === "checkbox" && isMarked) onToggle(record, field);
								else onMark(cell);
							}}
							onDoubleClick={() => {
								if (canEdit && field.type !== "checkbox" && !isOpen) onEdit(cell);
							}}
							ref={isMarked ? editing : undefined}
							role="gridcell"
							style={{ width } as CSSProperties}
						>
							{isMarked && isOpen && !isPopup(field) ? null : (
								<ValueView field={field} value={record.values[field.id]} />
							)}
							{isMarked && isOpen ? (
								<div className={isPopup(field) ? undefined : styles.editor}>
									<CellEditor anchor={editing} field={field} initial={initial} onEnd={onEnd} record={record} />
								</div>
							) : null}
						</div>
					);
				})}
			</div>
		);
	},
	(a, b) =>
		a.line.record === b.line.record &&
		a.line.top === b.line.top &&
		a.line.n === b.line.n &&
		a.stamp === b.stamp &&
		a.markedField === b.markedField &&
		a.isOpen === b.isOpen &&
		a.canEdit === b.canEdit &&
		a.records === b.records &&
		a.shape === b.shape &&
		a.onToggle === b.onToggle,
);

const isPopup = ({ type }: Field) => type === "select" || type === "multi" || type === "link" || type === "long";
