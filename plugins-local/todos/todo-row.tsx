// One to-do: its tick, its text, when it is due or was done, and what can be done with it.

import { Checkbox, IconButton, Link } from "@earendil-works/elanor-react";
import {
	ArrowUpwardIcon,
	ConfirmPopover,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	useAction,
	useLinkHref,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type HeldTodos, nameOf, pathTo } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Todo } from "./own.ts";
import { SendSheet } from "./send-sheet.tsx";
import styles from "./todos.module.css";

/** The row. `named`: it says which list it is from. */
export function TodoRow({
	held,
	todo,
	today,
	named,
	mark,
	onEdit,
}: {
	readonly held: HeldTodos;
	readonly todo: Todo;
	readonly today: string;
	readonly named: boolean;
	/** The value of its marks for the page forms; `undefined`: it has none. */
	readonly mark: "" | undefined;
	readonly onEdit: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const linkHref = useLinkHref();
	const sheet = useSheet();
	const { id, project, text, due, done, doneOn } = todo;
	const sending = `send-${id}`;
	const late = !done && due !== "" && due < today;
	return (
		<li className={styles.row} data-todo={id} data-todo-late={late ? "" : undefined}>
			<Checkbox.Root
				aria-label={t("tick", text)}
				checked={done}
				className={styles.tick}
				disabled={action.pending}
				onCheckedChange={(next) => void action.run((ctx) => held.plain.tick({ id, done: next, day: today }, ctx))}
			>
				<Checkbox.Indicator />
			</Checkbox.Root>
			<div className={styles.what}>
				<span className={done ? styles.doneText : undefined} data-tenant-title={mark}>
					{text}
				</span>
				<span className={styles.facts}>
					{named ? (
						<Link href={linkHref(pathTo(project))} title={project}>
							{nameOf(project)}
						</Link>
					) : null}
					{done && doneOn !== "" ? <span title={doneOn}>{t("doneOn", doneOn, today)}</span> : null}
					{!done && due !== "" ? (
						<span
							className={late ? styles.late : undefined}
							data-tenant-state={late && mark === "" ? "waiting" : undefined}
							title={t("dueWhat", due, late)}
						>
							{t("due", due, today)}
						</span>
					) : null}
				</span>
				<ErrorLine text={action.error} />
			</div>
			<div className={styles.acts}>
				{done ? null : (
					<>
						<IconButton
							aria-label={t("send")}
							data-todo-send=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => sheet.open(sending)}
						>
							<ArrowUpwardIcon />
						</IconButton>
						<IconButton
							aria-label={t("edit")}
							data-todo-edit=""
							density="compact"
							hierarchy="tertiary"
							onClick={onEdit}
						>
							<EditIcon />
						</IconButton>
					</>
				)}
				<ConfirmPopover
					act={t("remove")}
					data={{ "data-tenant-page": "" }}
					onConfirm={async (ctx) => void (await held.plain.remove({ id, was: { text, due } }, ctx))}
					text={text}
					title={t("removeAsk")}
					trigger={
						<IconButton aria-label={t("remove")} data-todo-remove="" density="compact" hierarchy="tertiary">
							<DeleteIcon />
						</IconButton>
					}
				/>
			</div>
			{sheet.isOpen(sending) ? <SendSheet onClose={() => sheet.close()} text={text} /> : null}
		</li>
	);
}
