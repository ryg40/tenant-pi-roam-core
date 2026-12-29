// Choosing a project: the local projects of open hc spaces and a folder input.

import { Button, ControlAndLabel, Heading, Input } from "@earendil-works/elanor-react";
import { ErrorLine, RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type HeldNotes, useOnlineLoad } from "./hold.ts";
import { messages } from "./messages.ts";
import styles from "./notes.module.css";
import { isFolder } from "./own.ts";

/** Lists open hc space projects and lets the owner open any local folder. */
export function ProjectChooser({
	held,
	currentProject,
	inSheet = false,
	onPick,
}: {
	readonly held: HeldNotes;
	readonly currentProject?: string;
	readonly inSheet?: boolean;
	readonly onPick: (folder: string) => void;
}) {
	const { t } = useMessages(messages);
	const { value: spaces, error } = useOnlineLoad(held, (ctx) => held.plain.spaces({}, ctx));
	const [typed, setTyped] = useState("");

	const normalized = normalizeTyped(typed);
	const canOpen = isFolder(normalized);

	// A sheet is a panel already.
	const card = inSheet ? undefined : "";

	return (
		<div
			className={inSheet ? styles.sheetChooser : styles.chooser}
			data-tenant-page={inSheet ? "" : undefined}
			data-tenant-parts={card}
		>
			{inSheet ? null : (
				<header className={styles.chooserHead} data-tenant-head="">
					<Heading level={1} size={3}>
						{t("title")}
					</Heading>
					<p className={styles.quiet}>{t("spacesHint")}</p>
				</header>
			)}
			<section className={styles.section} data-tenant-card={card}>
				<Heading data-tenant-section="" level={2} size={5}>
					{t("openSpaces")}
				</Heading>
				{error === undefined ? null : <ErrorLine text={error} />}
				{spaces === undefined ? (
					error === undefined ? (
						<p className={styles.quiet}>{t("reading")}</p>
					) : null
				) : spaces.projects.length === 0 ? (
					<p className={styles.quiet}>{t(spaces.hcAvailable ? "noSpaces" : "hcUnavailable")}</p>
				) : (
					<RowList data={{ "data-tenant-list": "" }}>
						{spaces.projects.map((item) => {
							const extra = item.spaces.filter((space) => space !== item.name);
							const description = extra.length === 0 ? item.project : `${item.project} · ${extra.join(", ")}`;
							return (
								<ValueRow
									description={<span className={styles.pathText}>{description}</span>}
									key={item.project}
									label={item.name}
									onChoose={() => onPick(item.project)}
									value={item.project === currentProject ? t("currentProject") : ""}
								/>
							);
						})}
					</RowList>
				)}
			</section>
			<form
				className={styles.folderForm}
				data-tenant-card={card}
				onSubmit={(event) => {
					event.preventDefault();
					if (canOpen) onPick(normalized);
				}}
			>
				<div className={styles.grow}>
					<ControlAndLabel label={t("folderLabel")}>
						<Input
							autoComplete="off"
							onValueChange={setTyped}
							placeholder={t("folderPlaceholder")}
							value={typed}
						/>
					</ControlAndLabel>
				</div>
				<Button disabled={!canOpen} hierarchy="secondary" type="submit">
					{t("openFolder")}
				</Button>
			</form>
		</div>
	);
}

function normalizeTyped(value: string): string {
	const trimmed = value.trim();
	return trimmed === "/" ? "/" : trimmed.replace(/\/+$/, "");
}
