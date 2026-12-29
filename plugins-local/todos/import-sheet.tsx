// The sheet that takes the text of a list file of Herdr: it shows what comes in before anything is added.

import { Button, ControlAndLabel, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, SheetFrame, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import { typedOf } from "./day.ts";
import { type HeldTodos, nameOf } from "./hold.ts";
import { missingOf, readList } from "./markdown.ts";
import { messages } from "./messages.ts";
import { IMPORT_MAX, type Todo } from "./own.ts";
import styles from "./todos.module.css";

/** The sheet for the list of `project`, which has `rows` now. */
export function ImportSheet({
	held,
	project,
	rows,
	onClose,
}: {
	readonly held: HeldTodos;
	readonly project: string;
	readonly rows: readonly Todo[];
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [text, setText] = useState("");
	const [added, setAdded] = useState<number>();
	const tooLarge = useMemo(() => new TextEncoder().encode(JSON.stringify(text)).length > IMPORT_MAX, [text]);
	const read = useMemo(() => readList(tooLarge ? "" : text), [text, tooLarge]);
	const missing = useMemo(() => missingOf(read.todos, rows), [read, rows]);
	const manyFiles = read.projects.length > 1;
	const take = async () => {
		const answer = await action.run((ctx) => held.plain.take({ project, text }, ctx));
		if (answer.kind === "done") setAdded(answer.value);
	};
	return (
		<SheetFrame onClose={onClose} title={t("importInto", nameOf(project))}>
			{added !== undefined ? (
				<div className={styles.sheet} data-tenant-page="" data-todos-sheet="imported">
					<output>{t("importDone", added)}</output>
					<div>
						<Button onClick={onClose}>{t("close")}</Button>
					</div>
				</div>
			) : (
				<div className={styles.sheet} data-tenant-page="" data-todos-sheet="import">
					<ControlAndLabel description={t("importWhat")} label={t("importText")}>
						<TextArea
							data-todos-import-text=""
							disabled={action.pending}
							monospace
							onValueChange={setText}
							rows={6}
							value={text}
						/>
					</ControlAndLabel>
					{tooLarge ? <ErrorLine text={t("importLarge")} /> : null}
					{manyFiles ? <ErrorLine text={t("manyFiles")} /> : null}
					{text.trim() === "" || tooLarge || manyFiles ? null : (
						<>
							{read.projects.map((of) => (
								<p className={styles.quiet} key={of}>
									{t("importOf", of)}
								</p>
							))}
							<strong>{t("importNew", missing.length)}</strong>
							<Lines lines={missing.map((todo) => `${todo.done ? "✓ " : ""}${typedOf(todo)}`)} />
							{missing.length === read.todos.length ? null : (
								<p className={styles.quiet}>{t("importThere", read.todos.length - missing.length)}</p>
							)}
							{read.others.length === 0 ? null : (
								<>
									<p className={styles.quiet}>{t("importOthers", read.others.length)}</p>
									<Lines lines={read.others} />
								</>
							)}
						</>
					)}
					<ErrorLine text={action.error} />
					<div>
						<Button
							data-todos-take=""
							disabled={action.pending || manyFiles || missing.length === 0}
							onClick={() => void take()}
						>
							{t("importTake", missing.length)}
						</Button>
					</div>
				</div>
			)}
		</SheetFrame>
	);
}

/** The most lines that the sheet draws of each kind. */
const SHOWN_MAX = 200;

/** The first lines of the file, in a box that scrolls, and the count of the rest. */
function Lines({ lines }: { readonly lines: readonly string[] }) {
	const { t } = useMessages(messages);
	if (lines.length === 0) return null;
	const more = lines.length - SHOWN_MAX;
	return (
		// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard
		<ul className={styles.lines} tabIndex={0}>
			{lines.slice(0, SHOWN_MAX).map((line, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: two lines can be equal, and none has a state
				<li key={at}>{line}</li>
			))}
			{more > 0 ? <li>{t("importMore", more)}</li> : null}
		</ul>
	);
}
