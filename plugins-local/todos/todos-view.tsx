// The page: the choice of a list, and the list of one project or of all of them.

import { Button, Container, Dropdown, Heading } from "@earendil-works/elanor-react";
import {
	AddIcon,
	type AppProps,
	ErrorLine,
	useLinks,
	useMessages,
	useSheet,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect } from "react";
import { type HeldTodos, nameOf } from "./hold.ts";
import { ListView } from "./list-view.tsx";
import { messages } from "./messages.ts";
import { NewListSheet } from "./new-list-sheet.tsx";
import type { Todo } from "./own.ts";
import styles from "./todos.module.css";
import { useProjectOf } from "./use-project-of.ts";
import { WithTodos } from "./with-todos.tsx";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function TodosView({ focus, route }: AppProps<string | null>) {
	const links = useLinks();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	return (
		<Container className={styles.page} data-tenant-page="" data-todos={route.value ?? ""}>
			<WithTodos onPage>{(held) => <Page held={held} route={route} />}</WithTodos>
		</Container>
	);
}

function Page({ held, route }: { readonly held: HeldTodos; readonly route: ViewRoute<string | null> }) {
	const { t } = useMessages(messages);
	const project = route.value;
	const { rows } = held.data.todos;
	return (
		<>
			<div data-tenant-head="">
				<Heading level={1} size={3}>
					{t("title")}
				</Heading>
			</div>
			<ListChoice held={held} onPick={route.go} project={project} rows={rows} />
			{project === null ? (
				<ListView held={held} onPage project={null} />
			) : project.startsWith("/") ? (
				<OfFolder held={held} key={project} project={project} replace={route.replace} />
			) : (
				<ListView held={held} key={project} onPage project={project} />
			)}
		</>
	);
}

/** The list of a folder. An address can name a worktree or a folder inside of a project: its project takes its place. */
function OfFolder({
	held,
	project,
	replace,
}: {
	readonly held: HeldTodos;
	readonly project: string;
	readonly replace: (project: string) => void;
}) {
	const { project: main, error } = useProjectOf(held, project, null);
	useEffect(() => {
		if (main !== undefined && main !== project) replace(main);
	}, [main, project, replace]);
	if (error !== undefined)
		return (
			<div data-semantic="negative" data-tenant-notice="">
				<ErrorLine text={error} />
			</div>
		);
	// Not before the server said it: a to-do that is added here goes to the list that shows.
	return main === project ? <ListView held={held} onPage project={project} /> : null;
}

const NEW_LIST = "new-list";

/** The lists with the count of their open to-dos, and the way to another one. */
function ListChoice({
	held,
	rows,
	project,
	onPick,
}: {
	readonly held: HeldTodos;
	readonly rows: readonly Todo[];
	readonly project: string | null;
	readonly onPick: (project: string | null) => void;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const open = new Map<string, number>(project === null ? [] : [[project, 0]]);
	for (const row of rows) open.set(row.project, (open.get(row.project) ?? 0) + (row.done ? 0 : 1));
	const names = Array.from(open.keys(), nameOf);
	const lists = Array.from(open, ([value, count]) => {
		const name = nameOf(value);
		// Two folders with one name show their paths.
		const shown = names.filter((each) => each === name).length > 1 ? value : name;
		return { value, label: t("listName", shown, count) };
	}).sort((a, b) => a.label.localeCompare(b.label));
	const total = [...open.values()].reduce((sum, count) => sum + count, 0);
	const items = [{ value: null, label: t("listName", t("all"), total) }, ...lists];
	return (
		<div className={styles.bar} data-tenant-tools="">
			<div className={styles.grow} data-todos-choice="">
				<Dropdown.Root<string | null> items={items} onValueChange={(next) => onPick(next)} value={project}>
					<Dropdown.Trigger aria-label={t("list")}>
						<Dropdown.Value />
						<Dropdown.Icon />
					</Dropdown.Trigger>
					<Dropdown.Portal>
						<Dropdown.Positioner>
							<Dropdown.Popup data-tenant-page="">
								<Dropdown.List>
									{items.map((item) => (
										<Dropdown.Item key={item.value ?? ""} value={item.value}>
											<Dropdown.ItemText>{item.label}</Dropdown.ItemText>
											<Dropdown.ItemIndicator />
										</Dropdown.Item>
									))}
								</Dropdown.List>
							</Dropdown.Popup>
						</Dropdown.Positioner>
					</Dropdown.Portal>
				</Dropdown.Root>
			</div>
			<Button
				data-todos-new-list=""
				hierarchy="secondary"
				iconStart={<AddIcon />}
				onClick={() => sheet.open(NEW_LIST)}
			>
				{t("newList")}
			</Button>
			{sheet.isOpen(NEW_LIST) ? <NewListSheet held={held} onClose={() => sheet.close()} onPick={onPick} /> : null}
		</div>
	);
}
