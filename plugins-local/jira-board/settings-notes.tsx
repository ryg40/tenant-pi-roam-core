// What the settings say of themselves: what became of a press, and why Jira could not be read.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { settingsMessages } from "./messages-settings.ts";
import type { Trouble } from "./own.ts";
import styles from "./settings.module.css";
import type { SaveState } from "./use-saves.ts";

/** The words for who manages a project. */
export const STYLES = { company: "settingsCompany", team: "settingsTeam" } as const;

const STATES = { none: "settingsEachSaved", saving: "settingsSaving", saved: "settingsSaved" } as const;

/** What became of the presses on the projects and their fields. What is not saved stays in sight while the page scrolls. */
export function SaveNote({ state: { last, failed } }: { readonly state: SaveState }) {
	const { t } = useMessages(settingsMessages);
	const hasFailed = failed.length > 0;
	return (
		<output className={hasFailed ? styles.failed : styles.saveNote} data-jb-save={hasFailed ? "failed" : last}>
			{hasFailed
				? failed.map(({ what, why }, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the list only grows at its end.
						<span className={styles.note} key={index}>
							<strong>{what}</strong>
							{why}
						</span>
					))
				: t(STATES[last])}
		</output>
	);
}

/** Why something of Jira could not be read. A refused sign-in has two causes, and Jira does not say which it is. */
export function ReadTrouble({
	trouble,
	variable,
	title,
}: {
	readonly trouble: Trouble;
	readonly variable: string | null;
	/** What could not be read, where the place does not say it. */
	readonly title?: string;
}) {
	const { t } = useMessages(settingsMessages);
	const { t: tb } = useMessages(messages);
	const isRefused = trouble.why === "sign-in" && variable !== null;
	return (
		<div className={styles.note} data-jb-trouble={trouble.why} data-tone="negative" role="alert">
			{title === undefined ? null : <strong>{title}</strong>}
			{isRefused ? (
				<>
					<strong>{t("settingsRefusedTitle")}</strong>
					<p>{t("settingsRefusedBody", variable)}</p>
				</>
			) : (
				tb("trouble", trouble.why, trouble.detail)
			)}
		</div>
	);
}
