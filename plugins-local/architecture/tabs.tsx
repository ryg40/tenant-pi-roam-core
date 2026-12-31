// The first line of the page: the tables, the views of the open one as tabs, and what is for the whole table.

import { IconButton } from "@earendil-works/elanor-react";
import {
	AddIcon,
	DeleteIcon,
	DownloadIcon,
	EditIcon,
	ExpandMoreIcon,
	Menu,
	MoreHorizIcon,
	RedoIcon,
	SubdirectoryArrowRightIcon,
	UndoIcon,
	UploadFileIcon,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useBase } from "./base.ts";
import type { View } from "./core/types.ts";
import { useDialog } from "./dialogs.ts";
import { messages } from "./messages.ts";
import styles from "./tabs.module.css";

/** The line. */
export function Tabs({
	onView,
	onUndo,
	onRedo,
	onExport,
}: {
	readonly onView: (view: number) => void;
	readonly onUndo: () => void;
	readonly onRedo: () => void;
	readonly onExport: (what: "csv" | "json") => void;
}) {
	const { shape, table, view, canEdit, desk, send, say } = useBase();
	const { t } = useMessages(messages);
	const dialog = useDialog();
	const { undo, redo } = desk.data.undo;
	const removeTable = async () => {
		const done = await send({ kind: "delete-table", table: table.id });
		if (done === undefined) return;
		const other = shape.views.find((one) => one.table !== table.id);
		if (other !== undefined) onView(other.id);
		say(t("deletedTable", table.name), done.change);
	};
	return (
		<div className={styles.bar}>
			<Menu.Root>
				<Menu.Trigger
					className={styles.table}
					render={<button aria-label={t("tableMenu", table.name)} type="button" />}
				>
					<span className={styles.name}>{table.name}</span>
					<ExpandMoreIcon />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={2}>
						<Menu.Popup>
							{shape.tables
								.filter(({ id }) => id !== table.id)
								.map(({ id, name }) => (
									<Menu.Item
										key={id}
										onClick={() => {
											const first = shape.views.find((one) => one.table === id);
											if (first !== undefined) onView(first.id);
										}}
									>
										{name}
									</Menu.Item>
								))}
							{shape.tables.length > 1 ? <Menu.Separator /> : null}
							<Menu.Item disabled={!canEdit} icon={<AddIcon />} onClick={() => dialog({ kind: "new-table" })}>
								{t("newTable")}
							</Menu.Item>
							<Menu.Item
								disabled={!canEdit}
								icon={<EditIcon />}
								onClick={() => dialog({ kind: "rename-table" })}
							>
								{t("renameTable")}
							</Menu.Item>
							<Menu.Item
								disabled={!canEdit || shape.tables.length === 1}
								icon={<DeleteIcon />}
								onClick={() => void removeTable()}
							>
								{t("deleteTable")}
							</Menu.Item>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<nav aria-label={t("views")} className={styles.tabs}>
				{shape.views
					.filter((one) => one.table === table.id)
					.map((one) => (
						<Tab key={one.id} isOpen={one.id === view.id} onView={onView} view={one} />
					))}
				<IconButton
					aria-label={t("newView")}
					disabled={!canEdit}
					onClick={() => dialog({ kind: "new-view" })}
					title={t("newView")}
				>
					<AddIcon />
				</IconButton>
			</nav>
			<div className={styles.end}>
				<IconButton
					aria-label={undo === null ? t("undo") : t("undoLast", t("action", undo.action, undo.subject))}
					disabled={!canEdit || undo === null}
					onClick={onUndo}
					title={undo === null ? t("undo") : t("undoLast", t("action", undo.action, undo.subject))}
				>
					<UndoIcon />
				</IconButton>
				<IconButton
					aria-label={redo === null ? t("redo") : t("redoLast", t("action", redo.action, redo.subject))}
					disabled={!canEdit || redo === null}
					onClick={onRedo}
					title={redo === null ? t("redo") : t("redoLast", t("action", redo.action, redo.subject))}
				>
					<RedoIcon />
				</IconButton>
				<Menu.Root>
					<Menu.Trigger render={<IconButton aria-label={t("more")} />}>
						<MoreHorizIcon />
					</Menu.Trigger>
					<Menu.Portal>
						<Menu.Positioner align="end" sideOffset={2}>
							<Menu.Popup>
								<Menu.Item
									disabled={!canEdit}
									icon={<UploadFileIcon />}
									onClick={() => dialog({ kind: "import" })}
								>
									{t("import")}
								</Menu.Item>
								<Menu.Separator />
								<Menu.Item icon={<DownloadIcon />} onClick={() => onExport("csv")}>
									{t("exportCsv")}
								</Menu.Item>
								<Menu.Item icon={<DownloadIcon />} onClick={() => onExport("json")}>
									{t("exportJson")}
								</Menu.Item>
							</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				</Menu.Root>
			</div>
		</div>
	);
}

/** One view. The open one has its menu beside its name. */
function Tab({
	view,
	isOpen,
	onView,
}: {
	readonly view: View;
	readonly isOpen: boolean;
	readonly onView: (view: number) => void;
}) {
	const { shape, canEdit, send, say } = useBase();
	const { t } = useMessages(messages);
	const dialog = useDialog();
	const siblings = shape.views.filter((one) => one.table === view.table);
	return (
		<span className={styles.tab} data-open={isOpen ? "" : undefined}>
			<button
				aria-current={isOpen ? "page" : undefined}
				className={styles.press}
				onClick={() => onView(view.id)}
				type="button"
			>
				{view.name}
			</button>
			{isOpen && canEdit ? (
				<Menu.Root>
					<Menu.Trigger
						className={styles.more}
						render={<button aria-label={t("viewMenu", view.name)} type="button" />}
					>
						<ExpandMoreIcon />
					</Menu.Trigger>
					<Menu.Portal>
						<Menu.Positioner align="start" sideOffset={2}>
							<Menu.Popup>
								<Menu.Item icon={<EditIcon />} onClick={() => dialog({ kind: "rename-view", view: view.id })}>
									{t("rename")}
								</Menu.Item>
								<Menu.Item
									icon={<SubdirectoryArrowRightIcon />}
									onClick={async () => {
										const done = await send({ kind: "duplicate-view", view: view.id });
										if (done?.id != null) onView(done.id);
									}}
								>
									{t("duplicate")}
								</Menu.Item>
								<Menu.Item
									disabled={siblings.length === 1}
									icon={<DeleteIcon />}
									onClick={async () => {
										const done = await send({ kind: "delete-view", view: view.id });
										if (done === undefined) return;
										onView(siblings.find((one) => one.id !== view.id)!.id);
										say(t("deletedView", view.name), done.change);
									}}
								>
									{t("remove")}
								</Menu.Item>
							</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				</Menu.Root>
			) : null}
		</span>
	);
}
