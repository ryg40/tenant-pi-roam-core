// The head of the grid: the names of the fields with their menu, the edge that sets a width, and the drag that moves a
// field to another place.

// biome-ignore-all lint/a11y/useSemanticElements: a table of HTML cannot leave out the rows that do not show
// biome-ignore-all lint/a11y/useFocusableInteractive: the grid has the focus and names the marked cell

import {
	AddIcon,
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	CalendarMonthIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	DeleteIcon,
	DescriptionIcon,
	EditIcon,
	ExpandMoreIcon,
	LayersIcon,
	LinkIcon,
	Menu,
	PublicIcon,
	SubdirectoryArrowRightIcon,
	TaskAltIcon,
	TitleIcon,
	useMessages,
	usePopup,
	ViewAgendaIcon,
	VisibilityOffIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type ComponentType, type PointerEvent, useRef, useState } from "react";
import { useBase } from "./base.ts";
import { type Column, type Field, type FieldType, type ViewConfig, WIDTHS } from "./core/types.ts";
import { useDialog } from "./dialogs.ts";
import styles from "./grid-head.module.css";
import { messages } from "./messages.ts";

/** The sign of each type. */
export const TYPE_ICONS: Readonly<Record<FieldType, ComponentType<{ className?: string }>>> = {
	text: TitleIcon,
	long: DescriptionIcon,
	number: NumberSign,
	checkbox: TaskAltIcon,
	date: CalendarMonthIcon,
	url: PublicIcon,
	select: ViewAgendaIcon,
	multi: LayersIcon,
	link: LinkIcon,
};

function NumberSign({ className }: { readonly className?: string }) {
	return (
		<svg
			aria-hidden="true"
			className={className}
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			viewBox="0 0 24 24"
		>
			<path d="M9 4 7 20M17 4l-2 16M4 9h16M3.5 15h16" />
		</svg>
	);
}

type Shown = { readonly field: Field; readonly width: number };

/** The head. `onWidth` hears each step of a drag, and its end. */
export function GridHead({
	columns,
	onWidth,
}: {
	readonly columns: readonly Shown[];
	readonly onWidth: (field: number, width: number, isEnd: boolean) => void;
}) {
	const { view, setConfig, canEdit } = useBase();
	const { t } = useMessages(messages);
	const dialog = useDialog();
	const head = useRef<HTMLDivElement>(null);
	/** The field that is dragged, and the one before which it would go; `null` is the end. */
	const [drag, setDrag] = useState<{ readonly field: number; readonly before: number | null }>();
	/** The place under the pointer. The first shown field stays first. */
	const placeAt = (x: number): number | null => {
		const cells = [...(head.current?.querySelectorAll<HTMLElement>("[data-field]") ?? [])];
		const next = cells.slice(1).find((cell) => {
			const { left, width } = cell.getBoundingClientRect();
			return x < left + width / 2;
		});
		return next === undefined ? null : Number(next.dataset.field);
	};
	/** Answers through `onMoved` when the press became a drag, so its end is no press on the menu. */
	const startDrag = (field: number, event: PointerEvent<HTMLElement>, onMoved: () => void) => {
		if (event.button !== 0 || event.pointerType === "touch" || !canEdit) return;
		const [element, start] = [event.currentTarget, event.clientX];
		let before: number | null | undefined;
		const move = (next: globalThis.PointerEvent) => {
			if (before === undefined && Math.abs(next.clientX - start) < 6) return;
			if (before === undefined) onMoved();
			before = placeAt(next.clientX);
			setDrag({ field, before });
		};
		const end = (last: globalThis.PointerEvent) => {
			element.removeEventListener("pointermove", move);
			element.removeEventListener("pointerup", end);
			element.removeEventListener("pointercancel", end);
			setDrag(undefined);
			if (before !== undefined && before !== field && last.type === "pointerup")
				setConfig(movedTo(view.config, field, before));
		};
		element.setPointerCapture(event.pointerId);
		element.addEventListener("pointermove", move);
		element.addEventListener("pointerup", end);
		element.addEventListener("pointercancel", end);
	};
	return (
		<div className={styles.head} ref={head} role="row">
			<div aria-label={t("rowNumber")} className={styles.corner} role="columnheader" />
			{columns.map((column, index) => (
				<div
					aria-sort={sortOf(view.config, column.field.id)}
					className={styles.cell}
					data-drop={drag?.before === column.field.id ? "" : undefined}
					data-dragged={drag?.field === column.field.id ? "" : undefined}
					data-field={column.field.id}
					data-first={index === 0 ? "" : undefined}
					key={column.field.id}
					role="columnheader"
					style={{ width: column.width }}
				>
					<FieldMenu
						field={column.field}
						index={index}
						onDrag={index === 0 ? undefined : (event, onMoved) => startDrag(column.field.id, event, onMoved)}
						shown={columns}
					/>
					<Edge column={column} onWidth={onWidth} />
				</div>
			))}
			<button
				aria-label={t("addField")}
				className={styles.add}
				data-drop={drag?.before === null ? "" : undefined}
				disabled={!canEdit}
				onClick={() => dialog({ kind: "new-field" })}
				type="button"
			>
				<AddIcon />
			</button>
		</div>
	);
}

/** The edge between two fields, which sets the width of the left one. */
function Edge({
	column: { field, width },
	onWidth,
}: {
	readonly column: Shown;
	readonly onWidth: (field: number, width: number, isEnd: boolean) => void;
}) {
	const { canEdit } = useBase();
	const { t } = useMessages(messages);
	const start = useRef<{ x: number; width: number }>(undefined);
	const within = (next: number) => Math.round(Math.max(WIDTHS.least, Math.min(WIDTHS.most, next)));
	const now = (event: PointerEvent) =>
		within((start.current?.width ?? width) + event.clientX - (start.current?.x ?? event.clientX));
	if (!canEdit) return null;
	return (
		<div
			aria-label={t("resize", field.name)}
			aria-orientation="vertical"
			aria-valuemax={WIDTHS.most}
			aria-valuemin={WIDTHS.least}
			aria-valuenow={width}
			className={styles.edge}
			onKeyDown={(event) => {
				if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
				event.preventDefault();
				event.stopPropagation();
				onWidth(field.id, within(width + (event.key === "ArrowRight" ? 20 : -20)), true);
			}}
			onPointerCancel={() => {
				start.current = undefined;
			}}
			onPointerDown={(event) => {
				event.preventDefault();
				event.stopPropagation();
				start.current = { x: event.clientX, width };
				event.currentTarget.setPointerCapture(event.pointerId);
			}}
			onPointerMove={(event) => {
				if (start.current !== undefined) onWidth(field.id, now(event), false);
			}}
			onPointerUp={(event) => {
				if (start.current !== undefined) onWidth(field.id, now(event), true);
				start.current = undefined;
			}}
			role="separator"
			tabIndex={-1}
		/>
	);
}

function FieldMenu({
	field,
	index,
	shown,
	onDrag,
}: {
	readonly field: Field;
	readonly index: number;
	readonly shown: readonly Shown[];
	readonly onDrag: ((event: PointerEvent<HTMLElement>, onMoved: () => void) => void) | undefined;
}) {
	const { view, table, setConfig, send, say, canEdit } = useBase();
	const { t } = useMessages(messages);
	const dialog = useDialog();
	const { config } = view;
	const Icon = TYPE_ICONS[field.type];
	const sort = config.sorts.find((one) => one.field === field.id);
	const isPrimary = field.id === table.primary;
	const popup = usePopup();
	const wasDragged = useRef(false);
	return (
		<Menu.Root popup={popup}>
			<Menu.Trigger
				className={styles.name}
				disabled={!canEdit}
				onClick={(event) => {
					// A press of the keyboard opens the menu by itself.
					if (event.detail > 0 && !wasDragged.current) popup.onOpenChange(true);
				}}
				// The menu opens at the end of a press: the start can be that of a drag.
				onMouseDown={(event) => event.preventBaseUIHandler()}
				onPointerDown={(event) => {
					wasDragged.current = false;
					onDrag?.(event, () => {
						wasDragged.current = true;
					});
				}}
				render={<button aria-label={t("fieldMenu", field.name)} tabIndex={-1} type="button" />}
			>
				<Icon className={styles.type} />
				<span className={styles.label}>{field.name}</span>
				{sort === undefined ? null : sort.down ? (
					<ArrowDownwardIcon className={styles.sort} />
				) : (
					<ArrowUpwardIcon className={styles.sort} />
				)}
				<ExpandMoreIcon className={styles.more} />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={2}>
					<Menu.Popup>
						<Menu.Item icon={<EditIcon />} onClick={() => dialog({ kind: "edit-field", field: field.id })}>
							{t("editField")}
						</Menu.Item>
						<Menu.Separator />
						<Menu.Item
							icon={<ArrowUpwardIcon />}
							onClick={() => setConfig({ ...config, sorts: [{ field: field.id, down: false }] })}
						>
							{t("sortUp")}
						</Menu.Item>
						<Menu.Item
							icon={<ArrowDownwardIcon />}
							onClick={() => setConfig({ ...config, sorts: [{ field: field.id, down: true }] })}
						>
							{t("sortDown")}
						</Menu.Item>
						<Menu.Item icon={<ViewAgendaIcon />} onClick={() => setConfig({ ...config, group: field.id })}>
							{t("groupByThis")}
						</Menu.Item>
						<Menu.Separator />
						<Menu.Item
							disabled={index < 2}
							icon={<ChevronLeftIcon />}
							onClick={() => setConfig(movedTo(config, field.id, shown[index - 1]?.field.id ?? null))}
						>
							{t("moveLeft")}
						</Menu.Item>
						<Menu.Item
							disabled={index === 0 || index === shown.length - 1}
							icon={<ChevronRightIcon />}
							onClick={() => setConfig(movedTo(config, field.id, shown[index + 2]?.field.id ?? null))}
						>
							{t("moveRight")}
						</Menu.Item>
						<Menu.Item
							disabled={isPrimary}
							icon={<VisibilityOffIcon />}
							onClick={() => setConfig(withColumn(config, field.id, { hidden: true }))}
						>
							{t("hide")}
						</Menu.Item>
						<Menu.Separator />
						<Menu.Item
							icon={<SubdirectoryArrowRightIcon />}
							onClick={() => void send({ kind: "duplicate-field", field: field.id })}
						>
							{t("duplicateField")}
						</Menu.Item>
						<Menu.Item
							disabled={isPrimary}
							icon={<DeleteIcon />}
							onClick={async () => {
								const done = await send({ kind: "delete-field", field: field.id });
								if (done !== undefined) say(t("deletedField", field.name), done.change);
							}}
						>
							{t("deleteField")}
						</Menu.Item>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** `config` with the column of `field` changed. */
export function withColumn(config: ViewConfig, field: number, next: Partial<Column>): ViewConfig {
	const columns = config.columns.some((column) => column.field === field)
		? config.columns.map((column) => (column.field === field ? { ...column, ...next } : column))
		: [...config.columns, { field, width: 180, hidden: false, ...next }];
	return { ...config, columns };
}

/** `config` with `field` before the field `before`, or at the end. */
export function movedTo(config: ViewConfig, field: number, before: number | null): ViewConfig {
	const column = config.columns.find((one) => one.field === field);
	if (column === undefined || field === before) return config;
	const rest = config.columns.filter((one) => one !== column);
	const at = before === null ? -1 : rest.findIndex((one) => one.field === before);
	return { ...config, columns: rest.toSpliced(at < 0 ? rest.length : at, 0, column) };
}

function sortOf({ sorts }: ViewConfig, field: number): "ascending" | "descending" | undefined {
	const sort = sorts.find((one) => one.field === field);
	return sort === undefined ? undefined : sort.down ? "descending" : "ascending";
}
