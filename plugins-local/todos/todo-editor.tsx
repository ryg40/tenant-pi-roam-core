// The field in which a person writes a to-do anew. When another page changes or deletes it meanwhile, the typed text
// stays, and the person decides.

import { Button, Input, Notice } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { typedOf, wordsOf } from "./day.ts";
import type { HeldTodos } from "./hold.ts";
import { messages } from "./messages.ts";
import { TEXT_MAX, type Todo, type TodoId, type Words } from "./own.ts";
import styles from "./todos.module.css";

/** What a person has in one editor. The list keeps it: the editor is drawn at another place when its row moves. */
export type Edit = {
	/** The to-do when the editor opened. */
	readonly start: Todo;
	readonly typed: string;
	/** The words that this edit replaces. */
	readonly was: Words;
	/** The id for adding it again: the same one for each try. */
	readonly again: TodoId;
};

/** The editor of a to-do that is `now` (`undefined`: it is gone). `focused`: it takes the focus when it is drawn. */
export function TodoEditor({
	held,
	edit,
	now,
	today,
	focused,
	onChange,
	onFocus,
	onClose,
}: {
	readonly held: HeldTodos;
	readonly edit: Edit;
	readonly now: Todo | undefined;
	readonly today: string;
	readonly focused: boolean;
	readonly onChange: (change: Partial<Pick<Edit, "typed" | "was">>) => void;
	readonly onFocus: () => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { start, typed, was, again } = edit;
	const words = wordsOf(typed, today);
	const changed = now !== undefined && (now.text !== was.text || now.due !== was.due);
	// While a save is on its way, the change that comes back is this one.
	const notice = action.pending ? null : now === undefined ? "gone" : changed ? "changed" : null;
	const save = async () => {
		const { id, project } = start;
		const { kind } = await action.run((ctx) =>
			now === undefined
				? held.plain.add({ id: again, project, words }, ctx)
				: held.plain.edit({ id, was, words }, ctx),
		);
		if (kind === "done") onClose();
	};
	return (
		<form
			className={styles.editor}
			data-todo-editor={notice ?? ""}
			onSubmit={(event) => {
				event.preventDefault();
				if (words.text !== "" && notice !== "changed") void save();
			}}
		>
			{notice === null ? null : (
				<Notice.Root semantic="warning">
					<Notice.Icon />
					<Notice.Title>{now === undefined ? t("editGone") : t("editChanged", typedOf(now))}</Notice.Title>
					{now === undefined ? null : (
						<Notice.Actions>
							<Notice.Action onClick={() => onChange({ was: { text: now.text, due: now.due } })}>
								{t("editMine")}
							</Notice.Action>
						</Notice.Actions>
					)}
				</Notice.Root>
			)}
			<div className={styles.bar}>
				<div className={styles.grow}>
					<Input
						aria-label={t("editText")}
						autoComplete="off"
						autoFocus={focused}
						data-todo-text=""
						maxLength={TEXT_MAX}
						onFocus={onFocus}
						onValueChange={(next) => onChange({ typed: next })}
						// The save closes the editor: words typed meanwhile would go with it.
						readOnly={action.pending}
						value={typed}
					/>
				</div>
				<Button
					data-todo-save=""
					disabled={action.pending || words.text === "" || notice === "changed"}
					type="submit"
				>
					{t(notice === "gone" ? "addAgain" : "save")}
				</Button>
				<Button hierarchy="tertiary" onClick={onClose}>
					{t("cancel")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</form>
	);
}
