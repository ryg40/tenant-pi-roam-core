// The strip over the screen that tells what became of files that a person pasted or dropped on the terminal, and that
// the page reads the clipboard. What the person types waits behind both, so both can be cancelled here.

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages, type Words } from "./messages.ts";
import { FILE_MAX } from "./own.ts";
import { FILES_MAX, type NotSent, type Sent } from "./sent-files.ts";
import styles from "./terminal-page.module.css";

/**
 * Tells how `sent` stands, and that more files came meanwhile (`missed`); `drop`: files are over the page now. `reading`:
 * the browser did not give the clipboard yet.
 */
export function FilesStrip({
	sent,
	missed,
	reading,
	onCancel,
	onDone,
}: {
	readonly sent: Sent | "drop";
	readonly missed: boolean;
	readonly reading: boolean;
	readonly onCancel: () => void;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const kind = sent === "drop" ? sent : sent.kind;
	if (kind === "sending" || (reading && kind !== "drop"))
		return (
			<output className={styles.strip} data-hc-terminal-files={kind === "sending" ? kind : "reading"}>
				<span className={styles.stripWords}>
					{sent !== "drop" && sent.kind === "sending" ? t("sending", sent.at, sent.of) : t("readingClipboard")}{" "}
					{t("typedWaits")}
					{missed ? ` ${t("missed")}` : null}
				</span>
				<Button data-hc-terminal-cancel="" density="compact" hierarchy="secondary" onClick={onCancel}>
					{t("cancel")}
				</Button>
			</output>
		);
	return (
		<output className={styles.strip} data-hc-terminal-files={kind}>
			<span className={styles.stripWords}>
				{sent === "drop" ? t("dropHere") : sentWords(sent, t)}
				{missed && sent !== "drop" ? ` ${t("missed")}` : null}
			</span>
			{kind === "not" || kind === "untyped" || kind === "folder-left" || (missed && sent !== "drop") ? (
				<Button density="compact" hierarchy="tertiary" onClick={onDone}>
					{t("dismiss")}
				</Button>
			) : null}
		</output>
	);
}

/** What became of the files, in words. */
function sentWords(sent: Sent, t: Words) {
	switch (sent.kind) {
		case "none":
			return null;
		case "sending":
			return t("sending", sent.at, sent.of);
		case "typed":
			return t("typed", sent.count);
		case "untyped":
			return (
				<>
					{t("untyped")} <span className={styles.target}>{sent.words}</span>
				</>
			);
		case "folder-left":
			return t("folderLeftOut");
		case "not":
			return (
				<>
					{sent.name === "" ? null : <span className={styles.target}>{sent.name} </span>}
					{notSentWords(sent.why, t)}
				</>
			);
	}
}

function notSentWords(why: NotSent, t: Words): string {
	switch (why) {
		case "many":
			return t("notSent_many", FILES_MAX);
		case "large":
			return t("notSent_large", FILE_MAX / 1e6);
		default:
			return t(`notSent_${why}`);
	}
}
