// The text of an entry, opened in its row: to read before the paste, and to change for this one copy.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import styles from "./finder.module.css";
import type { ShownText } from "./hold.ts";
import { type Copyable, cardOf, type Entry, type Library, sourceOf, withFiles, worksAlone } from "./library.ts";
import { messages } from "./messages.ts";
import { NeedsLine } from "./needs-line.tsx";
import type { Copied } from "./use-copy.ts";

/** The text. `refused`: the browser gave this copy no clipboard, so the text is selected for the keys of the person. */
export function TextShown({
	entry,
	source,
	shown,
	refused,
	onChange,
	onCopy,
}: {
	readonly entry: Entry;
	readonly source: Library["source"];
	readonly shown: ShownText;
	readonly refused: Copied | undefined;
	readonly onChange: (shown: ShownText) => void;
	readonly onCopy: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const { of, text } = shown;
	const field = useRef<HTMLTextAreaElement>(null);
	// Each refusal is a new one, and the other text has no selection yet: the line below says that it is selected.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the other text needs the selection again.
	useEffect(() => {
		if (refused === undefined) return;
		field.current?.focus();
		field.current?.select();
	}, [refused, of]);
	const { name } = entry;
	const original = entry.kind === "prompt" ? entry.original : null;
	const copyable: Copyable = of === "original" && original !== null ? original : entry;
	const { files, fileCount } = copyable;
	return (
		<div className={styles.shown}>
			{refused !== undefined ? (
				<p className={styles.refused} role="alert">
					{t("noClipboard")}
				</p>
			) : null}
			{entry.kind === "concept" ? <p className={styles.idea}>{entry.idea}</p> : null}
			{entry.kind === "prompt" && worksAlone(copyable) ? <p className={styles.alone}>{t("alone")}</p> : null}
			{original === null ? null : (
				<div className={styles.acts}>
					{of === "text" ? <span>{t("adapted")}</span> : <NeedsLine of={original} />}
					<Button
						data-prompts-original={of}
						density="compact"
						hierarchy="tertiary"
						onClick={() =>
							onChange(
								of === "text"
									? { name, of: "original", text: original.text }
									: { name, of: "text", text: entry.text },
							)
						}
					>
						{t(of === "text" ? "showOriginal" : "showAdapted")}
					</Button>
				</div>
			)}
			<textarea
				aria-label={t("textOf", entry.title)}
				className={styles.text}
				data-kind={entry.kind}
				data-prompts-text={name}
				onChange={({ target }) => onChange({ name, of, text: target.value })}
				ref={field}
				spellCheck={false}
				title={t("change")}
				value={text}
			/>
			<div className={styles.acts}>
				{entry.kind === "concept" ? (
					<Button
						data-prompts-card=""
						density="compact"
						hierarchy="secondary"
						onClick={() => onCopy(cardOf(entry, text))}
					>
						{t("copyCard")}
					</Button>
				) : null}
				{files !== null && files.length > 0 ? (
					<Button density="compact" hierarchy="secondary" onClick={() => onCopy(withFiles({ ...copyable, text }))}>
						{t("copyWithFiles", { count: fileCount, kilobytes: Math.ceil(sizeOf(copyable) / 1024) })}
					</Button>
				) : null}
				{files === null ? <span>{t("tooManyFiles")}</span> : null}
				<a href={sourceOf(entry, source)} rel="noopener" target="_blank">
					{t("source")}
				</a>
			</div>
		</div>
	);
}

/** The length of the text with its files, in bytes. */
function sizeOf(copyable: Copyable): number {
	return new TextEncoder().encode(withFiles(copyable)).length;
}
