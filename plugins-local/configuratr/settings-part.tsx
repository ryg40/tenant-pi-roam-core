// The settings files of the harnesses: servr's list of keys, each with its value and the way to change it.

import { RowHeading, RowList, RowNote, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useChangeSheet } from "./change-sheet.tsx";
import { HARNESS_NAMES } from "./harnesses.ts";
import { messages } from "./messages.ts";
import type { Setting, Setup } from "./own.ts";
import styles from "./setup-view.module.css";
import type { SetupHeld } from "./states.tsx";

/** The files. */
export function SettingsPart({ held, setup }: { readonly held: SetupHeld; readonly setup: Setup }) {
	const { t } = useMessages(messages);
	const { open, sheet } = useChangeSheet(held, setup);
	return (
		<>
			<p className={styles.note}>{t("settingsWhat")}</p>
			{setup.files.map(({ harness, path, state, settings }) => (
				<section className={styles.group} key={harness}>
					<RowHeading>{HARNESS_NAMES[harness]}</RowHeading>
					<RowList>
						<RowNote>{path}</RowNote>
						{state === "ok" ? (
							<ValueRow
								data={{ "data-setup-copies": harness }}
								label={t("copies")}
								onChoose={() => open({ kind: "copies", file: harness, path })}
							/>
						) : null}
						{state === "ok" ? (
							settings.map((setting) => (
								<ValueRow
									data={{ "data-setup-setting": `${harness}.${setting.key}` }}
									key={setting.key}
									label={setting.key}
									onChoose={() => open({ kind: "setting", harness, key: setting.key })}
									value={<Short setting={setting} />}
								/>
							))
						) : (
							<RowNote>{t("fileState", state)}</RowNote>
						)}
					</RowList>
				</section>
			))}
			{sheet}
		</>
	);
}

/** The first line of a value, and how many more there are. */
function Short({ setting: { lines } }: { readonly setting: Setting }) {
	const { t } = useMessages(messages);
	const [first] = lines ?? [];
	if (lines === null) return t("notSet");
	if (first === undefined) return t("none");
	return lines.length === 1 ? first : `${first} ${t("more", lines.length - 1)}`;
}
