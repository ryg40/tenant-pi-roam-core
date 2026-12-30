// The text of an entry, opened in its row: to read before the paste, and to change.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./finder.module.css";
import { type Copyable, cardOf, type Entry, type Library, sourceOf, withFiles, worksAlone } from "./library.ts";
import { messages } from "./messages.ts";
import { storedOf, textOf, type Version } from "./version.ts";

/** The text, with the buttons for more than it. */
export function TextShown({
	entry,
	source,
	version,
	onChange,
	onCopy,
}: {
	readonly entry: Entry;
	readonly source: Library["source"];
	readonly version: Version;
	readonly onChange: (version: Version) => void;
	readonly onCopy: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const { of } = version;
	const text = textOf(entry, version);
	const stored = storedOf(entry, version);
	const { files, fileCount } = stored;
	const shown = { ...stored, text };
	const original = entry.kind === "prompt" ? entry.original : null;
	return (
		<div className={styles.shown}>
			{entry.kind === "concept" ? <p className={styles.idea}>{entry.idea}</p> : null}
			{entry.kind === "prompt" && worksAlone(stored) ? <p className={styles.alone}>{t("alone")}</p> : null}
			{original === null ? null : (
				<div className={styles.acts}>
					{of === "text" ? <span>{t("adapted")}</span> : null}
					<Button
						data-prompts-original={of}
						density="compact"
						hierarchy="tertiary"
						onClick={() => onChange({ ...version, of: of === "text" ? "original" : "text" })}
					>
						{t(of === "text" ? "showOriginal" : "showAdapted")}
					</Button>
				</div>
			)}
			<textarea
				aria-label={t("textOf", entry.title)}
				className={styles.text}
				data-kind={entry.kind}
				data-prompts-text={entry.name}
				onChange={({ target }) =>
					onChange({ ...version, [of]: target.value === stored.text ? undefined : target.value })
				}
				spellCheck={false}
				title={t("change")}
				value={text}
			/>
			<div className={styles.acts}>
				<Button
					data-prompts-as-stored=""
					density="compact"
					disabled={version[of] === undefined}
					focusableWhenDisabled
					hierarchy="tertiary"
					onClick={() => onChange({ ...version, [of]: undefined })}
				>
					{t("undoChange")}
				</Button>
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
					<Button density="compact" hierarchy="secondary" onClick={() => onCopy(withFiles(shown))}>
						{t("copyWithFiles", { count: fileCount, kilobytes: Math.ceil(sizeOf(shown) / 1024) })}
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
