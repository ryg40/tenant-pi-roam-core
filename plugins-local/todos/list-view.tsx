// One list, or all of them: the field for a new to-do, the open ones with the first due on top, and the done ones
// folded. The same on the page and beside a session.

import { Button, Collapsible, CopyButton, EmptyState, Input, TextArea } from "@earendil-works/elanor-react";
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import {
	ChevronRightIcon,
	ErrorLine,
	plugin,
	UploadFileIcon,
	useAction,
	useMessages,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { typedOf, wordsOf } from "./day.ts";
import { type HeldTodos, nameOf, useToday } from "./hold.ts";
import { ImportSheet } from "./import-sheet.tsx";
import { listText } from "./markdown.ts";
import { messages } from "./messages.ts";
import { TEXT_MAX, type Todo, type TodoId, type Words } from "./own.ts";
import { todosPlugin } from "./plugin.ts";
import { type Edit, TodoEditor } from "./todo-editor.tsx";
import { TodoRow } from "./todo-row.tsx";
import styles from "./todos.module.css";

/** What a person typed and did not save, by project (`""`: all of them): a redraw or another page of Pi keeps it. */
const Unsaved = plugin(todosPlugin.name).pageSlot<{
	/** For a new to-do. */
	readonly adding: string;
	/** The to-dos in an editor: a row that moves or goes takes no text with it. */
	readonly edits: readonly Edit[];
}>("unsaved", { initial: { adding: "", edits: [] } });

/** The list of `project`; `null`: all of them. Give it a `key` of the project. */
export function ListView({
	held,
	project,
	onPage = false,
}: {
	readonly held: HeldTodos;
	readonly project: string | null;
	/** On the page, which has the marks of the page forms; else in the panel beside a session. */
	readonly onPage?: boolean;
}) {
	const mark = onPage ? "" : undefined;
	const { t } = useMessages(messages);
	const today = useToday();
	const [{ edits }, setUnsaved] = usePageSlot(Unsaved, project ?? "");
	const setEdits = (change: (before: readonly Edit[]) => readonly Edit[]) =>
		setUnsaved((before) => ({ ...before, edits: change(before.edits) }));
	/** The one that has the focus, or had it last. */
	const [editing, setEditing] = useState<TodoId>();
	const [unfolded, setUnfolded] = useState(false);
	const all = held.data.todos.rows;
	const rows = project === null ? all : all.filter((row) => row.project === project);
	// The rows come in the order in which they were added, and a sort keeps it for equal ones.
	const open = rows.filter(({ done }) => !done).sort((a, b) => order(a.due || "~", b.due || "~"));
	const done = rows.filter((row) => row.done).sort((a, b) => order(b.doneOn, a.doneOn));
	const openIds = new Set(open.map(({ id }) => id));
	const moved = edits.filter(({ start }) => !openIds.has(start.id));
	/** Opens an editor for `todo`. One with nothing new in it closes. */
	const edit = (todo: Todo) => {
		const { id, text, due } = todo;
		setEdits((before) => [
			...before.filter(({ start, typed }) => typed !== typedOf(start)),
			{ start: todo, typed: typedOf(todo), was: { text, due }, again: uuidv7() as TodoId },
		]);
		setEditing(id);
	};
	const editor = (one: Edit) => {
		const { id } = one.start;
		return (
			<TodoEditor
				edit={one}
				focused={id === editing}
				held={held}
				key={id}
				now={rows.find((row) => row.id === id)}
				onChange={(change) =>
					setEdits((before) => before.map((each) => (each.start.id === id ? { ...each, ...change } : each)))
				}
				// After a save that the person left and came back to, a text typed since stays.
				onClose={() =>
					setEdits((before) => before.filter(({ start, typed }) => start.id !== id || typed !== one.typed))
				}
				onFocus={() => setEditing(id)}
				today={today}
			/>
		);
	};
	const row = (todo: Todo) => (
		<TodoRow
			held={held}
			key={todo.id}
			mark={mark}
			named={project === null}
			onEdit={() => edit(todo)}
			today={today}
			todo={todo}
		/>
	);
	return (
		<>
			{project === null ? (
				<p className={styles.quiet}>{t("chooseList")}</p>
			) : (
				<div className={styles.part} data-tenant-card={mark}>
					<Adding held={held} project={project} today={today} />
					<Tools held={held} project={project} rows={rows} />
				</div>
			)}
			{/* Their rows went, to the done ones or for good. */}
			{moved.length === 0 ? null : (
				<div className={styles.part} data-tenant-card={mark}>
					{moved.map(editor)}
				</div>
			)}
			<div data-tenant-card={mark}>
				{open.length === 0 ? (
					<EmptyState.Root data-tenant-empty={mark} data-todos-none="">
						<EmptyState.Body>
							<EmptyState.Copy>
								<EmptyState.Title level={2}>{t("none")}</EmptyState.Title>
								<EmptyState.Description>{t("noneWhat")}</EmptyState.Description>
							</EmptyState.Copy>
						</EmptyState.Body>
					</EmptyState.Root>
				) : (
					<ul className={styles.rows} data-tenant-list={mark} data-todos-open="">
						{open.map((todo) => {
							const one = edits.find(({ start }) => start.id === todo.id);
							return one === undefined ? (
								row(todo)
							) : (
								<li key={todo.id}>
									<div>{editor(one)}</div>
								</li>
							);
						})}
					</ul>
				)}
			</div>
			{done.length === 0 ? null : (
				<Collapsible.Root data-tenant-card={mark} data-todos-done="" onOpenChange={setUnfolded} open={unfolded}>
					<Collapsible.Trigger className={styles.fold}>
						<span aria-hidden="true" className={styles.chevron}>
							<ChevronRightIcon />
						</span>
						{t("done", done.length)}
					</Collapsible.Trigger>
					<Collapsible.Panel>
						<ul className={styles.rows} data-tenant-list={mark}>
							{done.map(row)}
						</ul>
					</Collapsible.Panel>
				</Collapsible.Root>
			)}
		</>
	);
}

/** Days as text: earlier ones first. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The field for a new to-do. */
function Adding({
	held,
	project,
	today,
}: {
	readonly held: HeldTodos;
	readonly project: string;
	readonly today: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [{ adding: typed }, setUnsaved] = usePageSlot(Unsaved, project);
	// The same words once more, after an answer that got lost, are the same to-do.
	const sent = useRef<{ readonly id: TodoId; readonly words: Words }>(undefined);
	const words = wordsOf(typed, today);
	const add = async () => {
		const last = sent.current;
		const id = last?.words.text === words.text && last.words.due === words.due ? last.id : (uuidv7() as TodoId);
		sent.current = { id, words };
		const { kind } = await action.run((ctx) => held.plain.add({ id, project, words }, ctx));
		if (kind !== "done") return;
		sent.current = undefined;
		// What was typed since stays.
		setUnsaved((now) => (now.adding === typed ? { ...now, adding: "" } : now));
	};
	return (
		<>
			<form
				className={styles.bar}
				onSubmit={(event) => {
					event.preventDefault();
					if (words.text !== "") void add();
				}}
			>
				<div className={styles.grow}>
					<Input
						aria-label={t("addTo", nameOf(project))}
						autoComplete="off"
						data-todos-add=""
						maxLength={TEXT_MAX}
						onValueChange={(next) => setUnsaved((now) => ({ ...now, adding: next }))}
						placeholder={t("addHint")}
						value={typed}
					/>
				</div>
				<Button disabled={action.pending || words.text === ""} type="submit">
					{t("add")}
				</Button>
			</form>
			<ErrorLine text={action.error} />
		</>
	);
}

const IMPORT = "import";

/** Import and Copy. */
function Tools({
	held,
	project,
	rows,
}: {
	readonly held: HeldTodos;
	readonly project: string;
	readonly rows: readonly Todo[];
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const [copyFailed, setCopyFailed] = useState(false);
	return (
		<>
			<div className={styles.bar}>
				<Button
					data-todos-import=""
					density="compact"
					hierarchy="tertiary"
					iconStart={<UploadFileIcon />}
					onClick={() => sheet.open(IMPORT)}
				>
					{t("import")}
				</Button>
				{rows.length === 0 ? null : (
					<CopyButton
						data-todos-copy=""
						density="compact"
						onCopyError={() => setCopyFailed(true)}
						onCopySuccess={() => setCopyFailed(false)}
						value={() => listText(project, rows)}
					>
						{t("copy")}
					</CopyButton>
				)}
			</div>
			{/* Only a secure page (https, localhost) may write to the clipboard. */}
			{copyFailed ? (
				<>
					<p className={styles.quiet}>{t("copyFailed")}</p>
					<TextArea aria-label={t("copyText")} monospace readOnly rows={6} value={listText(project, rows)} />
				</>
			) : null}
			{sheet.isOpen(IMPORT) ? (
				<ImportSheet held={held} onClose={() => sheet.close()} project={project} rows={rows} />
			) : null}
		</>
	);
}
