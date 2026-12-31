// The Architecture page: it holds the open database for an owner, says why it is not open, and shows a view of it.

import { Button, EmptyState } from "@earendil-works/elanor-react";
import {
	AddIcon,
	type AppProps,
	CloseIcon,
	ErrorLine,
	NotAvailable,
	UploadFileIcon,
	useAction,
	useHeld,
	useLinks,
	useMe,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useDeferredValue,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { type Base, BaseProvider, useBase } from "./base.ts";
import { CARD_HEIGHTS, Cards } from "./cards.tsx";
import { Architecture, type Mark } from "./contract.ts";
import { csvOf, recordsOf, shownFields } from "./core/csv.ts";
import { exportFile } from "./core/export-file.ts";
import { shownBy, valuesFor } from "./core/query.ts";
import type { RecordRow, Value, ViewConfig } from "./core/types.ts";
import { type Dialog, DialogProvider, useDialog } from "./dialogs.ts";
import { FieldSheet, NameSheet } from "./forms.tsx";
import { GRID_HEIGHTS, Grid } from "./grid.tsx";
import { FoldedGroups, type HeldDesk, type HeldTables, useOnline, useOwner } from "./hold.ts";
import { ImportSheet } from "./import-sheet.tsx";
import { messages } from "./messages.ts";
import { Desk, type Order } from "./own.ts";
import { RecordPanel } from "./record-panel.tsx";
import { RecordStore } from "./records.ts";
import type { TablesRoute } from "./route.ts";
import { linesOf } from "./rows.ts";
import styles from "./tables-view.module.css";
import { Tabs } from "./tabs.tsx";
import { Tools } from "./tools.tsx";
import { UnsavedList } from "./unsaved.tsx";
import { wire } from "./wire.ts";

const TABLES_READ = ["mark", "shape"] as const;
const DESK_READ = ["undo"] as const;
const PATH_READ = ["path"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

type Route = AppProps<TablesRoute>["route"];

/** The page. */
export function TablesView({ focus, route }: Pick<AppProps<TablesRoute>, "focus" | "route">) {
	const links = useLinks();
	const me = useMe();
	const params = useOwner() ? {} : undefined;
	const tables = useHeld(Architecture, params, TABLES_READ);
	const desk = useHeld(Desk, params, DESK_READ);
	const { t } = useMessages(messages);
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	if (tables.kind === "unavailable" || desk.kind === "unavailable") return <NotAvailable />;
	if (tables.kind === "failed") return <Failed text={tables.error} />;
	if (desk.kind === "failed") return <Failed text={desk.error} />;
	if (tables.kind === "loading" || desk.kind === "loading") return <Quiet>{t("loading")}</Quiet>;
	const { mark } = tables.held.data;
	switch (mark.kind) {
		case "opening":
			return <Quiet>{t("loading")}</Quiet>;
		case "failed":
			return <Failed text={t("refusal", mark.code, mark.detail)} />;
		case "open":
			// Another file is another page: what a person began on the one before, a form, a preview or a notice, ends.
			return <Open desk={desk.held} key={mark.database} mark={mark} route={route} tables={tables.held} />;
	}
}

function Quiet({ children }: { readonly children: ReactNode }) {
	return (
		<div className={styles.page} data-architecture="" data-tenant-page="window">
			<output className={styles.quiet}>{children}</output>
		</div>
	);
}

function Failed({ text }: { readonly text: string }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.page} data-architecture="" data-tenant-page="window">
			<div className={styles.quiet} data-semantic="negative" data-tenant-notice="">
				<h1>{t("failedTitle")}</h1>
				<ErrorLine text={text} />
			</div>
		</div>
	);
}

/** Follows the records of the open database. */
function useRecords(tables: HeldTables, mark: Extract<Mark, { kind: "open" }>, isOnline: boolean) {
	const [store] = useState(() => new RecordStore());
	const action = useAction(tables);
	const follow = useEffectEvent((to: Extract<Mark, { kind: "open" }>) =>
		store.follow(to, async (since, after) => {
			const part = await action.overlap((ctx) =>
				since === null ? tables.plain.records({ after }, ctx) : tables.plain.changed({ since, after }, ctx),
			);
			return part.kind === "done" ? part.value : part.error;
		}),
	);
	useEffect(() => {
		if (isOnline) void follow(mark);
	}, [mark, isOnline]);
	return { store, loaded: useSyncExternalStore(store.subscribe, store.now) };
}

function Open({
	tables,
	desk,
	mark,
	route,
}: {
	readonly tables: HeldTables;
	readonly desk: HeldDesk;
	readonly mark: Extract<Mark, { kind: "open" }>;
	readonly route: Route;
}) {
	const { t } = useMessages(messages);
	const isOnline = useOnline();
	const { store, loaded } = useRecords(tables, mark, isOnline);
	const action = useAction(desk);
	const sheet = useSheet();
	const [dialog, setDialog] = useState<Dialog>({ kind: "import" });
	const [note, setNote] = useState<{ readonly text: string; readonly change: number | undefined }>();
	const searchNow = useRef("");
	/** The configuration of a view that the server does not have yet. */
	const [draft, setDraft] = useState<{ readonly view: number; readonly config: ViewConfig }>();
	const { shape } = tables.data;
	const { database } = mark;

	const say = useCallback((text: string, change?: number) => setNote({ text, change }), []);
	useEffect(() => {
		if (note === undefined) return;
		const timer = setTimeout(() => setNote(undefined), note.change === undefined ? 5_000 : 10_000);
		return () => clearTimeout(timer);
	}, [note]);

	const { overlap } = action;
	const send = useCallback<Base["send"]>(
		async (order: Order) => {
			const answer = await overlap((ctx) => desk.plain.change({ database, order }, ctx));
			if (answer.kind === "failed") say(answer.error);
			else if (answer.value.kind === "refused") say(t("refusal", answer.value.code, answer.value.detail));
			else return answer.value;
			return undefined;
		},
		[overlap, desk, database, say, t],
	);
	const edit = useCallback<Base["edit"]>(
		async (record, field, value, was) => {
			const values = { [field]: value };
			const end = store.guess(record, values);
			const order = { kind: "edit", record, values: wire(values), was: wire({ [field]: was }) } as const;
			const answer = await overlap((ctx) => desk.plain.change({ database, order }, ctx));
			end(answer.kind === "done" && answer.value.kind === "done" ? answer.value.change : undefined);
			if (answer.kind === "failed") return { kind: "failed", text: answer.error };
			if (answer.value.kind === "done") return { kind: "done" };
			const { code, detail } = answer.value;
			return code === "moved" ? { kind: "moved" } : { kind: "failed", text: t("refusal", code, detail) };
		},
		[store, overlap, desk, database, t],
	);

	const saved = shape.views.find(({ id }) => id === route.value.view) ?? shape.views[0];
	const view = useMemo(
		() => (saved !== undefined && draft?.view === saved.id ? { ...saved, config: draft.config } : saved),
		[saved, draft],
	);
	const table = shape.tables.find(({ id }) => id === view?.table);
	const fields = useMemo(() => shape.fields.filter((field) => field.table === table?.id), [shape, table]);
	const { byId } = loaded;
	const nameOf = useCallback(
		(record: RecordRow) => {
			const primary = shape.tables.find(({ id }) => id === record.table)?.primary ?? 0;
			return String(record.values[primary] ?? "");
		},
		[shape],
	);
	const names = useCallback(
		(to: number | string) => {
			if (typeof to === "string") return to;
			const record = byId.get(to);
			return record === undefined ? undefined : nameOf(record) || t("unnamed");
		},
		[byId, nameOf, t],
	);
	const setConfig = useCallback(
		(config: ViewConfig) => {
			if (view === undefined) return;
			const next = { view: view.id, config };
			setDraft(next);
			void send({ kind: "change-view", view: view.id, config: wire(config) }).then(() =>
				setDraft((now) => (now === next ? undefined : now)),
			);
		},
		[view, send],
	);
	const viewId = view?.id ?? null;
	const openRecord = useCallback(
		(record: number | null) => {
			// Another record in the open panel takes the place of the one before: Back closes the panel.
			const to = { view: viewId, record };
			if (route.value.record === null) route.go(to);
			else route.replace(to);
		},
		[route, viewId],
	);

	const base = useMemo<Base | undefined>(
		() =>
			view === undefined || table === undefined
				? undefined
				: {
						shape,
						table,
						fields,
						view,
						records: byId,
						change: mark.change,
						database,
						desk,
						canEdit: isOnline,
						nameOf,
						names,
						send,
						edit,
						setConfig,
						say,
						openRecord,
					},
		[
			shape,
			table,
			fields,
			view,
			byId,
			mark.change,
			database,
			desk,
			isOnline,
			nameOf,
			names,
			send,
			edit,
			setConfig,
			say,
			openRecord,
		],
	);

	if (loaded.error !== undefined && !loaded.isReady) return <Failed text={loaded.error} />;
	if (base === undefined || !loaded.isReady) return <Quiet>{t("loading")}</Quiet>;
	const { undo, redo } = desk.data.undo;
	const step = async (kind: "undo" | "redo") => {
		const last = kind === "undo" ? undo : redo;
		if (last === null) return;
		if ((await send({ kind, change: last.id })) !== undefined)
			say(t(kind === "undo" ? "undone" : "redone", t("action", last.action, last.subject)));
	};
	/** Undoes the change that the notice names. The server refuses when another one came after it. */
	const undoNoted = async ({ text, change }: NonNullable<typeof note>) => {
		setNote(undefined);
		if (change !== undefined && (await send({ kind: "undo", change })) !== undefined) say(t("undone", text));
	};
	const openDialog = (next: Dialog) => {
		setDialog(next);
		sheet.open("dialog");
	};
	return (
		<BaseProvider value={base}>
			<DialogProvider value={openDialog}>
				{/* biome-ignore lint/a11y/noStaticElementInteractions: the undo of the page, wherever the focus is in it */}
				<div
					className={styles.page}
					data-architecture=""
					data-tenant-page="window"
					onKeyDown={(event) => {
						const isField =
							event.target instanceof HTMLElement && event.target.matches("input, textarea, select");
						if (isField || event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey)) return;
						event.preventDefault();
						void step(event.shiftKey ? "redo" : "undo");
					}}
				>
					<div className={styles.card} data-tenant-card="">
						<div className={styles.frame} data-tenant-body="">
							<Tabs
								onExport={(what) => exportAs(what, base, searchNow.current)}
								onRedo={() => void step("redo")}
								onUndo={() => void step("undo")}
								onView={(id) => route.go({ view: id, record: null })}
							/>
							{isOnline ? null : <output className={styles.offline}>{t("offline")}</output>}
							<UnsavedList />
							<div className={styles.main}>
								<Content base={base} key={base.view.id} searchNow={searchNow} />
								{route.value.record === null ? null : <RecordPanel id={route.value.record} />}
							</div>
						</div>
					</div>
					<div aria-live="polite" className={styles.notes}>
						{note === undefined ? null : (
							<div className={styles.note}>
								<span>{note.text}</span>
								{note.change === undefined ? null : (
									<Button density="compact" hierarchy="secondary" onClick={() => void undoNoted(note)}>
										{t("undo")}
									</Button>
								)}
								<button aria-label={t("close")} onClick={() => setNote(undefined)} type="button">
									<CloseIcon />
								</button>
							</div>
						)}
					</div>
					{sheet.isOpen("dialog") ? (
						<OpenDialog
							dialog={dialog}
							onClose={() => {
								// The page of a new view took the place of the sheet.
								if (sheet.isOpen("dialog")) sheet.close();
							}}
							onView={(id) => route.go({ view: id, record: null })}
						/>
					) : null}
				</div>
			</DialogProvider>
		</BaseProvider>
	);
}

/** The tools of a view with its grid or its cards. */
function Content({
	base,
	searchNow,
}: {
	readonly base: Base;
	/** Has the search while this view shows, for an export. */
	readonly searchNow: RefObject<string>;
}) {
	const { view, fields, table, records, names, send } = base;
	const { t } = useMessages(messages);
	const isNarrow = useNarrowViewport();
	const [search, setSearch] = useState("");
	const searched = useDeferredValue(search);
	useEffect(() => {
		searchNow.current = search;
		return () => {
			searchNow.current = "";
		};
	}, [search, searchNow]);
	const [folded, setFolded] = usePageSlot(FoldedGroups, String(view.id));
	const own = useMemo(() => [...records.values()].filter((record) => record.table === table.id), [records, table.id]);
	const lines = useMemo(
		() => linesOf(view, fields, own, names, searched, folded, isNarrow ? CARD_HEIGHTS : GRID_HEIGHTS),
		[view, fields, own, names, searched, folded, isNarrow],
	);
	const add = async (group: Value | null) => {
		const values = valuesFor(view.config, fields, group);
		return (await send({ kind: "add-record", table: table.id, values: wire(values) }))?.id ?? undefined;
	};
	/** Adds a record to a group of the grid. One that the view does not show opens in the panel. */
	const addTo = async (group: Value | null) => {
		const id = await add(group);
		if (id === undefined) return;
		const added = { id, table: table.id, key: "", values: valuesFor(view.config, fields, group), off: [] };
		if (shownBy(view.config, fields, [added], names, searched).length > 0) return id;
		base.openRecord(id);
		return;
	};
	const addAndOpen = async () => {
		const id = await add(null);
		if (id !== undefined) base.openRecord(id);
	};
	const fold = (key: string) =>
		setFolded(folded.includes(key) ? folded.filter((one) => one !== key) : [...folded, key]);
	const isFolded = lines.groups.length > 0 && lines.groups.every((key) => folded.includes(key));
	return (
		<div className={styles.content}>
			<Tools
				count={lines.count}
				groups={lines.groups.length}
				isFolded={isFolded}
				onAdd={() => void addAndOpen()}
				onFoldAll={() => setFolded(isFolded ? [] : lines.groups)}
				onSearch={setSearch}
				search={search}
				total={own.length}
			/>
			{own.length === 0 ? (
				<Empty base={base} onAdd={() => void addAndOpen()} />
			) : lines.count === 0 ? (
				<EmptyState.Root className={styles.empty}>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={2}>{t("noFit")}</EmptyState.Title>
							<EmptyState.Description>{t("noFitText")}</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			) : isNarrow ? (
				<Cards lines={lines} onFold={fold} />
			) : (
				<Grid lines={lines} onAdd={addTo} onFold={fold} />
			)}
		</div>
	);
}

function Empty({ base, onAdd }: { readonly base: Base; readonly onAdd: () => void }) {
	const { t } = useMessages(messages);
	const dialog = useDialog();
	const desk = useHeld(Desk, {}, PATH_READ);
	return (
		<EmptyState.Root className={styles.empty}>
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{t("emptyTitle")}</EmptyState.Title>
					<EmptyState.Description>{t("emptyText")}</EmptyState.Description>
				</EmptyState.Copy>
				<div className={styles.buttons}>
					<Button
						disabled={!base.canEdit}
						hierarchy="primary"
						iconStart={<UploadFileIcon />}
						onClick={() => dialog({ kind: "import" })}
					>
						{t("import")}
					</Button>
					<Button disabled={!base.canEdit} hierarchy="secondary" iconStart={<AddIcon />} onClick={onAdd}>
						{t("addRecord")}
					</Button>
				</div>
				{desk.kind === "ready" ? (
					<p className={styles.path}>
						{t("emptyPath")} <code>{desk.held.data.path}</code>
					</p>
				) : null}
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/** The sheet that a button opened. */
function OpenDialog({
	dialog,
	onClose,
	onView,
}: {
	readonly dialog: Dialog;
	readonly onClose: () => void;
	readonly onView: (view: number) => void;
}) {
	const { shape, table, send } = useBase();
	const { t } = useMessages(messages);
	switch (dialog.kind) {
		case "import":
			return <ImportSheet onClose={onClose} />;
		case "new-field":
			return <FieldSheet field={undefined} onClose={onClose} />;
		case "edit-field":
			return <FieldSheet field={shape.fields.find(({ id }) => id === dialog.field)} onClose={onClose} />;
		case "new-view":
			return (
				<NameSheet
					act={t("create")}
					name=""
					onClose={onClose}
					onName={async (name) => {
						const done = await send({ kind: "add-view", table: table.id, name, config: null });
						if (done?.id != null) onView(done.id);
						return done !== undefined;
					}}
					title={t("newView")}
				/>
			);
		case "rename-view":
			return (
				<NameSheet
					act={t("save")}
					name={shape.views.find(({ id }) => id === dialog.view)?.name ?? ""}
					onClose={onClose}
					onName={async (name) => (await send({ kind: "change-view", view: dialog.view, name })) !== undefined}
					title={t("renameView")}
				/>
			);
		case "new-table":
			return (
				<NameSheet
					act={t("create")}
					name=""
					onClose={onClose}
					onName={async (name) => {
						const done = await send({ kind: "add-table", name });
						if (done?.id != null) onView(done.id);
						return done !== undefined;
					}}
					title={t("newTable")}
				/>
			);
		case "rename-table":
			return (
				<NameSheet
					act={t("save")}
					name={table.name}
					onClose={onClose}
					onName={async (name) => (await send({ kind: "rename-table", table: table.id, name })) !== undefined}
					title={t("renameTable")}
				/>
			);
	}
}

/** Gives the browser a file with the shown records, or with the whole table. */
function exportAs(what: "csv" | "json", { table, shape, view, fields, records, names }: Base, search: string): void {
	const all = [...records.values()];
	const own = all.filter((record) => record.table === table.id);
	const text =
		what === "csv"
			? // The mark at the start tells a program for tables that the text is UTF-8.
				`\uFEFF${csvOf(shownFields(view, fields), recordsOf(view, fields, own, names, search), names)}`
			: exportFile(table, shape, all, "architecture", new Date());
	const address = URL.createObjectURL(new Blob([text], { type: what === "csv" ? "text/csv" : "application/json" }));
	const link = document.createElement("a");
	link.href = address;
	link.download = `${(what === "csv" ? view.name : table.name).replace(/[^\p{L}\p{N}._-]+/gu, "-")}.${what}`;
	link.click();
	// The browser has the file at the end of this turn.
	setTimeout(() => URL.revokeObjectURL(address), 0);
}
